import * as vscode from "vscode";
import { PtyManager } from "./PtyManager";

/**
 * Adapts a PtyManager to VS Code's Pseudoterminal contract so it shows up as a
 * normal terminal tab inside VS Code. This is the LOCAL view of the same PTY
 * the remote PWA connects to — both sides see and type into one shell.
 *
 * Design decision D4: the LOCAL terminal is the source of truth for size.
 * setDimensions() here drives PtyManager.resize(); the remote PWA follows
 * (unless allowRemoteResize is on).
 */
export class RemotePseudoterminal implements vscode.Pseudoterminal {
  private writeEmitter = new vscode.EventEmitter<string>();
  private closeEmitter = new vscode.EventEmitter<number>();
  onDidWrite = this.writeEmitter.event;
  onDidClose = this.closeEmitter.event;

  private disposers: Array<() => void> = [];

  constructor(private pty: PtyManager) {}

  open(initialDimensions: vscode.TerminalDimensions | undefined): void {
    if (initialDimensions) {
      this.pty.resize(initialDimensions.columns, initialDimensions.rows);
    }
    // Snapshot before subscribing: everything up to this point goes to replay.
    // New data subscribed synchronously next — no gap between snapshot and listener.
    const sb = this.pty.scrollback();
    this.disposers.push(
      this.pty.onData((data) => this.writeEmitter.fire(data.toString("utf8")))
    );
    this.disposers.push(
      this.pty.onExit((code) => this.closeEmitter.fire(code))
    );
    // Replay whatever the shell output before open() was called.
    if (sb.length > 0) {
      this.writeEmitter.fire(sb.toString("utf8"));
    }
  }

  /** User typed into the VS Code terminal tab. */
  handleInput(data: string): void {
    this.pty.write(data);
  }

  /** VS Code terminal panel resized -> drive the real PTY (source of truth). */
  setDimensions(dimensions: vscode.TerminalDimensions): void {
    this.pty.resize(dimensions.columns, dimensions.rows);
  }

  close(): void {
    for (const d of this.disposers) {
      try {
        d();
      } catch {
        /* ignore */
      }
    }
    this.disposers = [];
    this.pty.dispose();
  }
}
