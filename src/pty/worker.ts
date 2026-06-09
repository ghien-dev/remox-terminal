/**
 * PTY worker — runs in system Node.js (not Electron Extension Host).
 * The Extension Host spawns this process so node-pty's native binary
 * uses the system Node ABI instead of Electron's incompatible one.
 *
 * Protocol: newline-delimited JSON on stdin (commands) / stdout (events).
 * stderr is reserved for fatal diagnostics.
 */

import * as path from "path";

const nodePty = require(path.join(__dirname, "..", "..", "node_modules", "node-pty"));

type InMsg =
  | { type: "spawn"; shell: string; cols: number; rows: number; cwd: string }
  | { type: "input"; data: string }   // base64
  | { type: "resize"; cols: number; rows: number }
  | { type: "kill" };

type OutMsg =
  | { type: "ready" }
  | { type: "data"; data: string }    // base64
  | { type: "exit"; code: number };

let proc: any = null;

function send(msg: OutMsg): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function handleMessage(msg: InMsg): void {
  if (msg.type === "spawn") {
    try {
      proc = nodePty.spawn(msg.shell, [], {
        name: "xterm-256color",
        cols: msg.cols,
        rows: msg.rows,
        cwd: msg.cwd,
        env: { ...process.env, TERM: "xterm-256color" },
      });
      proc.onData((data: string) => {
        send({ type: "data", data: Buffer.from(data, "utf8").toString("base64") });
      });
      proc.onExit(({ exitCode }: { exitCode: number }) => {
        send({ type: "exit", code: exitCode ?? 0 });
        process.exit(0);
      });
      send({ type: "ready" });
    } catch (e: any) {
      process.stderr.write("worker spawn error: " + (e?.message ?? String(e)) + "\n");
      process.exit(1);
    }
  } else if (msg.type === "input") {
    proc?.write(Buffer.from(msg.data, "base64").toString("utf8"));
  } else if (msg.type === "resize") {
    try { proc?.resize(msg.cols, msg.rows); } catch { /* ignore */ }
  } else if (msg.type === "kill") {
    try { proc?.kill(); } catch { /* ignore */ }
    process.exit(0);
  }
}

// Read newline-delimited JSON from stdin
let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buf += chunk;
  const lines = buf.split("\n");
  buf = lines.pop()!;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) { continue; }
    try { handleMessage(JSON.parse(trimmed)); } catch { /* ignore malformed */ }
  }
});
process.stdin.on("end", () => process.exit(0));
