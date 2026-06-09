import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import * as cp from "child_process";
import { RingBuffer } from "../server/RingBuffer";

export interface PtySize {
  cols: number;
  rows: number;
}

type DataListener = (data: Buffer) => void;
type ExitListener = (code: number, signal?: number) => void;

export class PtyManager {
  private worker: cp.ChildProcess;
  private ring: RingBuffer;
  private dataListeners = new Set<DataListener>();
  private exitListeners = new Set<ExitListener>();
  private _size: PtySize;
  private _alive = true;

  constructor(opts: {
    shell?: string;
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    cols: number;
    rows: number;
    scrollbackBytes: number;
  }) {
    this.ring = new RingBuffer(opts.scrollbackBytes);
    this._size = { cols: opts.cols, rows: opts.rows };

    const shell = opts.shell && opts.shell.trim().length > 0
      ? opts.shell
      : defaultShell();

    const nodeExe = findSystemNode();
    const workerScript = path.join(__dirname, "worker.js");

    this.worker = cp.spawn(nodeExe, [workerScript], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, ...(opts.env ?? {}) },
    });

    // Send spawn command to worker
    this.send({
      type: "spawn",
      shell,
      cols: opts.cols,
      rows: opts.rows,
      cwd: opts.cwd ?? process.env.HOME ?? process.cwd(),
    });

    // Parse newline-delimited JSON from worker stdout
    let buf = "";
    this.worker.stdout!.setEncoding("utf8");
    this.worker.stdout!.on("data", (chunk: string) => {
      buf += chunk;
      const lines = buf.split("\n");
      buf = lines.pop()!;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) { continue; }
        try {
          const msg = JSON.parse(trimmed);
          if (msg.type === "data") {
            const raw = Buffer.from(msg.data, "base64");
            this.ring.push(raw);
            for (const l of this.dataListeners) {
              try { l(raw); } catch { /* ignore */ }
            }
          } else if (msg.type === "exit") {
            this._alive = false;
            for (const l of this.exitListeners) {
              try { l(msg.code ?? 0); } catch { /* ignore */ }
            }
          }
        } catch { /* ignore malformed */ }
      }
    });

    this.worker.on("exit", () => {
      if (this._alive) {
        this._alive = false;
        for (const l of this.exitListeners) {
          try { l(0); } catch { /* ignore */ }
        }
      }
    });

    this.worker.on("error", (err) => {
      this._alive = false;
      throw err;
    });
  }

  private send(msg: object): void {
    if (this.worker.stdin && !this.worker.stdin.destroyed) {
      this.worker.stdin.write(JSON.stringify(msg) + "\n");
    }
  }

  write(data: Buffer | string): void {
    if (!this._alive) { return; }
    const b64 = typeof data === "string"
      ? Buffer.from(data, "utf8").toString("base64")
      : data.toString("base64");
    this.send({ type: "input", data: b64 });
  }

  resize(cols: number, rows: number): void {
    if (!this._alive || cols <= 0 || rows <= 0) { return; }
    this._size = { cols, rows };
    this.send({ type: "resize", cols, rows });
  }

  get size(): PtySize { return this._size; }
  get alive(): boolean { return this._alive; }

  scrollback(): Buffer { return this.ring.snapshot(); }

  onData(l: DataListener): () => void {
    this.dataListeners.add(l);
    return () => this.dataListeners.delete(l);
  }

  onExit(l: ExitListener): () => void {
    this.exitListeners.add(l);
    return () => this.exitListeners.delete(l);
  }

  dispose(): void {
    this.dataListeners.clear();
    this.exitListeners.clear();
    this._alive = false;
    this.send({ type: "kill" });
    try { this.worker.kill(); } catch { /* ignore */ }
  }
}

function findSystemNode(): string {
  // NVM symlink (Windows NVM for Windows)
  if (process.env.NVM_SYMLINK) {
    const p = path.join(process.env.NVM_SYMLINK, "node.exe");
    if (fs.existsSync(p)) { return p; }
  }
  // NODE env var (set by npm when running scripts)
  if (process.env.NODE && fs.existsSync(process.env.NODE)) {
    return process.env.NODE;
  }
  // Search PATH
  const ext = process.platform === "win32" ? ".exe" : "";
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const p = path.join(dir, `node${ext}`);
    if (fs.existsSync(p)) { return p; }
  }
  throw new Error(
    "Cannot find system Node.js. Set NVM_SYMLINK or add Node to PATH."
  );
}

function defaultShell(): string {
  if (process.platform === "win32") {
    return process.env.COMSPEC || "cmd.exe";
  }
  return process.env.SHELL || (os.userInfo().shell ?? "/bin/bash");
}
