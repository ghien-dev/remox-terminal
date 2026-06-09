# Remox

> **A control plane for your coding agent.**
> Stop babysitting Claude Code. Get pinged the moment it needs you, approve from
> your phone, and drop into the full terminal only when you actually want to.

Remox is an open-source VS Code extension. You run Claude Code in it as usual;
Remox watches the **agent lifecycle** (via Claude Code hooks) and mirrors the
session to a phone-friendly web client. When Claude finishes, asks a question,
or requests permission, Remox tells you — so you can go do other work and come
back only when there's a real human-in-the-loop moment.

You stay in control of the network: Remox hosts a **local API** on `127.0.0.1`
and **you** expose it with your own tunnel (Cloudflare / Tailscale / ngrok).
No cloud relay of ours sits in the middle.

> **Status:** v0.1.0. The remote-terminal engine works today (view + type from
> anywhere, exact clone, reconnect). The agent-lifecycle layer (hooks, status,
> one-tap approve) is the active roadmap — see [ROADMAP.md](ROADMAP.md).

---

## Why this exists

Autonomous coding agents run for minutes, then stop and need a human: *"can I run
this command?"*, *"which option?"*, *"I'm done."* The annoying part isn't the
work — it's **watching the terminal waiting for those moments.**

Most "remote terminal" tools just stream bytes and make you watch. Remox is built
the other way around: it understands *why* you'd look — agent idle, needs input,
permission request — and signals you. The full terminal is the fallback for when
you need to dig in, not the thing you babysit.

That's the difference between **remote access** (a commodity) and an **agent
control plane** (the point).

## Why Claude Code first

Claude Code has the clearest human-in-the-loop model of any agent: explicit
permission prompts plus a hook system that *tells you* when it stops or needs
input. Remox is sharpest where that signal is sharpest, so v1 focuses there.

The engine underneath is agent-agnostic — adding other agents later is an
*adapter*, not a rewrite (see [ROADMAP.md](ROADMAP.md) Phase 4). "Multi-agent
later" is a real promise, not a retrofit.

---

## How it works

```
VS Code Extension (Node)
  Pseudoterminal ⇄ node-pty ⇄ Claude Code (or any command)   ← owns the PTY master
       │                         ▲
       │                         └─ Claude Code hooks ──► lifecycle events  [Phase 1]
       │
  Local API  http+ws  on 127.0.0.1:7682
       │  GET /health     → status + derived agent state
       │  WS  /terminal    → raw output ↔ raw keystrokes        (works today)
       │  WS  /events       → structured lifecycle events        [Phase 1]
       ▼
  you expose 127.0.0.1:7682 with your own tunnel
       ▼
  PWA → status badge + one-tap approve + full terminal fallback
```

**Today:** raw PTY bytes → `xterm.js` (exact clone, colors, TUIs), raw
keystrokes back (text, arrows, `Ctrl-C`), size-follow, scrollback replay on
reconnect, token-gated, loopback-bound.

**Next (Phase 1):** Claude Code hooks → `/events` → a real "Claude is waiting
for you" status, instead of screen-scraping.

---

## Quick start

```bash
npm install
npm run compile          # press F5 in VS Code to launch the Extension Dev Host
```

1. **`Remox: Open Remote Terminal`** — a terminal tab opens. Run `claude` in it.
2. **`Remox: Show Connection Info`** — copy your auth token.
3. Expose the local port with your tunnel:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:7682   # put Cloudflare Access in front
   ```
4. Open the **PWA** (`pwa/index.html`), enter your tunnel URL + token, connect.

Full setup, settings, and commands: see below and [SECURITY.md](SECURITY.md).

---

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `remox.port` | `7682` | Local TCP port (always bound to `127.0.0.1`). |
| `remox.shell` | `""` | Shell to spawn; empty = system default. |
| `remox.scrollbackBytes` | `65536` | Recent output kept for reconnect replay. |
| `remox.allowRemoteResize` | `false` | Let the PWA drive terminal size. |

## Commands

`Remox: Open Remote Terminal` · `Remox: Show Connection Info` ·
`Remox: Regenerate Auth Token` · `Remox: Restart Local Server`

---

## ⚠️ Security — read before exposing

Remox gives **remote shell access to your machine**. The built-in token is a
tripwire, not real authentication. Put proper auth (Cloudflare Access /
Tailscale ACL) in front of your tunnel, always use `wss://`, and never expose
the port without it. Details and threat model: **[SECURITY.md](SECURITY.md)**.

## Project docs

- **[POSITIONING.md](POSITIONING.md)** — what Remox is and why.
- **[ROADMAP.md](ROADMAP.md)** — how the agent-control-plane story gets built.
- **[SECURITY.md](SECURITY.md)** — threat model and what you must do.

## Distribution

> Uses `@homebridge/node-pty-prebuilt-multiarch` to avoid building `node-pty`
> from source. For a published `.vsix`, ship prebuilt binaries per OS × arch ×
> VS Code Electron ABI.

## License

MIT — built in the open as a personal project. Contributions and adapters welcome.
