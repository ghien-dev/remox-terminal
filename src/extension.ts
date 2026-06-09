import * as vscode from "vscode";
import { PtyManager } from "./pty/PtyManager";
import { RemotePseudoterminal } from "./pty/RemotePseudoterminal";
import { LocalServer } from "./server/LocalServer";
import { generateToken } from "./auth/token";

const TOKEN_KEY = "remox.authToken";

let server: LocalServer | undefined;
let activePty: PtyManager | null = null;
let statusBar: vscode.StatusBarItem;
let outputChannel: vscode.OutputChannel;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  outputChannel = vscode.window.createOutputChannel("Remox Terminal");
  context.subscriptions.push(outputChannel);
  outputChannel.show(true);

  // Persist a token across sessions; generate on first run.
  let token = context.globalState.get<string>(TOKEN_KEY);
  if (!token) {
    token = generateToken();
    await context.globalState.update(TOKEN_KEY, token);
  }

  const cfg = () => vscode.workspace.getConfiguration("remox");

  // Start the local API server.
  await startServer(context, () => context.globalState.get<string>(TOKEN_KEY) ?? "", context.extensionPath);

  // Status bar entry.
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "remox.showConnectionInfo";
  updateStatusBar();
  statusBar.show();
  context.subscriptions.push(statusBar);

  // --- Commands ---
  context.subscriptions.push(
    vscode.commands.registerCommand("remox.openTerminal", () => openRemoteTerminal(cfg)),
    vscode.commands.registerCommand("remox.showConnectionInfo", () => showConnectionInfo(context, cfg)),
    vscode.commands.registerCommand("remox.regenerateToken", async () => {
      const next = generateToken();
      await context.globalState.update(TOKEN_KEY, next);
      vscode.window.showInformationMessage("Remox: auth token regenerated. Existing remote sessions are now invalid.");
      updateStatusBar();
    }),
    vscode.commands.registerCommand("remox.restartServer", async () => {
      await stopServer();
      await startServer(context, () => context.globalState.get<string>(TOKEN_KEY) ?? "", context.extensionPath);
      vscode.window.showInformationMessage("Remox: local server restarted.");
      updateStatusBar();
    })
  );
}

async function startServer(context: vscode.ExtensionContext, getToken: () => string, extensionPath?: string): Promise<void> {
  const port = vscode.workspace.getConfiguration("remox").get<number>("port", 7682);
  const pwaDir = extensionPath ? require("path").join(extensionPath, "pwa") : undefined;
  server = new LocalServer(port, getToken, {
    getPty: () => activePty,
    allowRemoteResize: () =>
      vscode.workspace.getConfiguration("remox").get<boolean>("allowRemoteResize", false),
  }, pwaDir);
  try {
    await server.start();
    log(`Local API listening on http://127.0.0.1:${port}`);
  } catch (err: any) {
    server = undefined;
    vscode.window.showErrorMessage(
      `Remox: could not bind port ${port} (${err?.message ?? err}). Change 'remox.port' and run 'Remox: Restart Local Server'.`
    );
  }
}

async function stopServer(): Promise<void> {
  if (server) {
    await server.stop();
    server = undefined;
  }
}

function openRemoteTerminal(cfg: () => vscode.WorkspaceConfiguration): void {
  try {
    _openRemoteTerminal(cfg);
  } catch (err: any) {
    const msg = err?.message ?? String(err);
    log(`ERROR in openRemoteTerminal: ${msg}`);
    vscode.window.showErrorMessage(`Remox: failed to open terminal — ${msg}`);
  }
}

function _openRemoteTerminal(cfg: () => vscode.WorkspaceConfiguration): void {
  log("openTerminal: start");
  if (activePty && activePty.alive) {
    vscode.window.showInformationMessage("Remox: a remote terminal is already open.");
    return;
  }

  const cwd =
    vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.env.HOME ?? process.cwd();
  log(`openTerminal: cwd=${cwd}`);

  const pty = new PtyManager({
    shell: cfg().get<string>("shell", ""),
    cwd,
    cols: 80,
    rows: 24,
    scrollbackBytes: cfg().get<number>("scrollbackBytes", 65536),
  });
  log("openTerminal: PtyManager created");
  activePty = pty;

  pty.onData(() => { /* keep set non-empty */ });

  const ptyImpl = new RemotePseudoterminal(pty);

  // Broadcast size whenever the local terminal drives a resize.
  const origResize = pty.resize.bind(pty);
  (pty as any).resize = (cols: number, rows: number) => {
    origResize(cols, rows);
    server?.broadcastSize(cols, rows);
  };

  log("openTerminal: creating VS Code terminal tab");
  const terminal = vscode.window.createTerminal({
    name: "Remox Remote",
    pty: ptyImpl,
  });
  terminal.show();
  log("openTerminal: terminal.show() called");

  pty.onExit(() => {
    if (activePty === pty) {
      activePty = null;
    }
    updateStatusBar();
  });

  updateStatusBar();
  log("Remote terminal opened.");
}

async function showConnectionInfo(
  context: vscode.ExtensionContext,
  cfg: () => vscode.WorkspaceConfiguration
): Promise<void> {
  const port = cfg().get<number>("port", 7682);
  const token = context.globalState.get<string>(TOKEN_KEY) ?? "";
  const localUrl = `http://127.0.0.1:${port}`;
  const wsPath = `/terminal?token=${token}`;

  const pick = await vscode.window.showQuickPick(
    [
      { label: "$(clippy) Copy token", action: "token" },
      { label: "$(clippy) Copy local health URL", action: "health" },
      { label: "$(clippy) Copy WS path (append to your tunnel URL)", action: "wspath" },
      { label: "$(info) How to expose to the internet", action: "help" },
    ],
    { title: `Remox listening on ${localUrl} · ${server ? "running" : "stopped"}` }
  );
  if (!pick) {
    return;
  }
  if (pick.action === "token") {
    await vscode.env.clipboard.writeText(token);
    vscode.window.showInformationMessage("Remox: token copied.");
  } else if (pick.action === "health") {
    await vscode.env.clipboard.writeText(`${localUrl}/health`);
    vscode.window.showInformationMessage("Remox: health URL copied.");
  } else if (pick.action === "wspath") {
    await vscode.env.clipboard.writeText(wsPath);
    vscode.window.showInformationMessage("Remox: WS path copied. Open the PWA, paste your tunnel base URL + this token.");
  } else if (pick.action === "help") {
    vscode.window.showInformationMessage(
      "Expose 127.0.0.1:" + port + " via your own tunnel. Example: 'cloudflared tunnel --url http://127.0.0.1:" + port + "'. Put auth (Cloudflare Access / Tailscale ACL) in front for real security. See SECURITY.md."
    );
  }
}

function updateStatusBar(): void {
  if (!statusBar) {
    return;
  }
  const open = activePty && activePty.alive;
  statusBar.text = open ? "$(remote) Remox: live" : "$(remote) Remox";
  statusBar.tooltip = open
    ? "Remote terminal open. Click for connection info."
    : "Click for connection info / open a remote terminal.";
}

function log(msg: string): void {
  outputChannel?.appendLine(`[${new Date().toISOString()}] ${msg}`);
}

export async function deactivate(): Promise<void> {
  if (activePty) {
    activePty.dispose();
    activePty = null;
  }
  await stopServer();
}
