import * as http from "http";
import * as fs from "fs";
import * as path from "path";
import { URL } from "url";
import { WebSocketServer, WebSocket, RawData } from "ws";
import { PtyManager } from "../pty/PtyManager";
import { verifyToken } from "../auth/token";

/**
 * The "complete local API". Binds to 127.0.0.1 only (D3): the user is expected
 * to expose this via their own tunnel (Cloudflare / Tailscale / ngrok), which
 * is the real auth boundary. The token here is defense-in-depth (D2).
 *
 * Protocol (see plan §5):
 *   - GET  /health                      -> JSON status
 *   - WS   /terminal?token=...          -> terminal stream
 *       server->client: text "hello" {cols,rows}, then BINARY raw output
 *       client->server: BINARY raw keystrokes; text "resize"/"ping"
 */
export interface ServerCallbacks {
  /** Provide the (single) active PtyManager, or null if none is open yet. */
  getPty: () => PtyManager | null;
  /** Whether the PWA is allowed to drive terminal size. */
  allowRemoteResize: () => boolean;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js":   "application/javascript",
  ".css":  "text/css",
};

export class LocalServer {
  private httpServer?: http.Server;
  private wss?: WebSocketServer;
  private clients = new Set<WebSocket>();
  private pwaDir: string;

  constructor(
    private port: number,
    private getToken: () => string,
    private cb: ServerCallbacks,
    pwaDir?: string
  ) {
    this.pwaDir = pwaDir ?? path.join(__dirname, "..", "..", "pwa");
  }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.httpServer = http.createServer((req, res) => this.handleHttp(req, res));
      this.wss = new WebSocketServer({ noServer: true });

      this.httpServer.on("upgrade", (req, socket, head) => {
        const { pathname, token } = this.parseReq(req);
        if (pathname !== "/terminal") {
          socket.destroy();
          return;
        }
        if (!verifyToken(token, this.getToken())) {
          // 401-style close during handshake.
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          this.wss!.emit("connection", ws, req);
        });
      });

      this.wss.on("connection", (ws) => this.handleWsConnection(ws));

      this.httpServer.on("error", (err) => reject(err));
      // Bind loopback only.
      this.httpServer.listen(this.port, "127.0.0.1", () => resolve());
    });
  }

  private parseReq(req: http.IncomingMessage): { pathname: string; token: string | null } {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${this.port}`);
    // Accept token via query (?token=) or header (x-remox-token / subprotocol).
    let token: string | null = url.searchParams.get("token");
    if (!token) {
      const h = req.headers["x-remox-token"];
      if (typeof h === "string") {
        token = h;
      }
    }
    return { pathname: url.pathname, token };
  }

  private handleHttp(req: http.IncomingMessage, res: http.ServerResponse): void {
    const { pathname } = this.parseReq(req);

    if (pathname === "/health") {
      const pty = this.cb.getPty();
      const body = JSON.stringify({
        ok: true,
        product: "remox-terminal",
        version: "0.1.0",
        terminalOpen: !!pty && pty.alive,
        size: pty?.size ?? null,
        clients: this.clients.size,
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(body);
      return;
    }

    // Serve PWA static files: / → index.html, /xterm.min.js, etc.
    const file = pathname === "/" ? "index.html" : pathname.replace(/^\//, "");
    const filePath = path.join(this.pwaDir, file);
    const ext = path.extname(filePath);
    if (MIME[ext] && fs.existsSync(filePath)) {
      res.writeHead(200, { "content-type": MIME[ext] });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  }

  private handleWsConnection(ws: WebSocket): void {
    const pty = this.cb.getPty();
    if (!pty || !pty.alive) {
      ws.send(JSON.stringify({ type: "error", message: "No terminal open. Run 'Remox: Open Remote Terminal' in VS Code." }));
      ws.close();
      return;
    }

    this.clients.add(ws);
    ws.binaryType = "nodebuffer";

    // 1) hello with current size + scrollback length
    const sb = pty.scrollback();
    ws.send(JSON.stringify({ type: "hello", cols: pty.size.cols, rows: pty.size.rows, scrollbackBytes: sb.length }));
    // 2) replay recent output so the screen isn't blank
    if (sb.length > 0) {
      ws.send(sb);
    }

    // 3) live output -> this client
    const unsub = pty.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });
    const unsubExit = pty.onExit((code) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "exit", code }));
        ws.close();
      }
    });

    ws.on("message", (raw: RawData, isBinary: boolean) => {
      const currentPty = this.cb.getPty();
      if (!currentPty || !currentPty.alive) {
        return;
      }
      if (isBinary) {
        // raw keystrokes -> straight into the PTY
        currentPty.write(raw as Buffer);
        return;
      }
      // text control messages
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg?.type === "resize" && this.cb.allowRemoteResize()) {
        if (typeof msg.cols === "number" && typeof msg.rows === "number") {
          currentPty.resize(msg.cols, msg.rows);
        }
      } else if (msg?.type === "ping") {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "pong", t: msg.t ?? Date.now() }));
        }
      } else if (msg?.type === "data" && typeof msg.data === "string") {
        // optional text-mode input (e.g. paste); raw binary is preferred.
        currentPty.write(msg.data);
      }
    });

    const cleanup = () => {
      unsub();
      unsubExit();
      this.clients.delete(ws);
    };
    ws.on("close", cleanup);
    ws.on("error", cleanup);
  }

  /** Broadcast a size change to all connected PWA clients (so they follow). */
  broadcastSize(cols: number, rows: number): void {
    const payload = JSON.stringify({ type: "size", cols, rows });
    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  get clientCount(): number {
    return this.clients.size;
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      for (const ws of this.clients) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
      this.clients.clear();
      this.wss?.close();
      if (this.httpServer) {
        this.httpServer.close(() => resolve());
      } else {
        resolve();
      }
    });
  }
}
