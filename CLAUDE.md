# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install          # Install dependencies
npm run compile      # TypeScript → ./out/ (CommonJS)
npm run watch        # Watch mode for development
```

There are no lint or test scripts. Press **F5** in VS Code to launch the Extension Development Host.

## Architecture

Remox is a VS Code extension that acts as a **control plane for autonomous coding agents** (initially Claude Code). It exposes a local HTTP+WebSocket server so a remote PWA client can mirror the agent's terminal and approve/deny permission prompts from a phone.

### Layers (bottom-up)

| Layer | Files | Responsibility |
|---|---|---|
| Engine | `src/pty/PtyManager.ts`, `src/server/RingBuffer.ts` | Owns the shell process (node-pty), fans output to all clients, keeps scrollback buffer |
| Transport | `src/server/LocalServer.ts`, `src/auth/token.ts` | HTTP + WebSocket on `127.0.0.1:7682`; token auth; `/health` and `/terminal` endpoints |
| Lifecycle | *(Phase 1 — not yet built)* | AgentAdapter contract, session state machine, `/events` WS stream |
| Experience | `src/extension.ts`, `pwa/index.html` | VS Code commands, terminal tab, remote PWA (xterm.js) |

### Key relationships

1. `activate()` in `extension.ts` → generates/persists auth token → starts `LocalServer` → registers 4 commands.
2. `openRemoteTerminal` command → creates `PtyManager` (shell process) → wraps in `RemotePseudoterminal` → VS Code terminal tab.
3. `LocalServer` receives WS connections on `/terminal`, replays `RingBuffer` scrollback, then streams live PTY output.
4. Remote clients send raw binary keystrokes or JSON control messages (`resize`, `ping`).
5. Local terminal resize → `PtyManager.resize()` → broadcasts `{ type: "size" }` to all remote WS clients.

### Security model

Token auth is a tripwire against accidents, **not** real authentication. Real auth lives at the tunnel layer (Cloudflare Access, Tailscale ACL, ngrok auth). The server binds to `127.0.0.1` only — the user provides their own tunnel. Read `SECURITY.md` before exposing to the internet.

## Phase 1 (next milestone)

The roadmap's Phase 1 converts the product from "remote terminal" to "agent control plane":
- Install Claude Code hooks that emit structured lifecycle events.
- Add a `/events` WebSocket stream carrying `{ type: "session_state", state: "waiting_human" | "running" | "idle" }` etc.
- Implement a session state machine in a new `AgentAdapter` contract.

All new lifecycle/hook code belongs in `src/agent/` (not yet created). The existing transport layer should remain unaware of agent semantics.

## Distribution note

Uses `@homebridge/node-pty-prebuilt-multiarch` to avoid compiling node-pty from source. For a published `.vsix`, prebuilt binaries must be bundled per OS × arch × VS Code Electron ABI.
