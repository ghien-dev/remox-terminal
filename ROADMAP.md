# Remox — Roadmap

Ordered so that **each milestone makes the agent-control-plane story more true**,
not just adds features. Feature names are deliberately technical/clear.

Legend: ✅ done (MVP) · ▶ next · ◻ later

---

## Phase 0 — Engine (done)

The remote-terminal core already built. This is the *fallback layer* in the new
framing: full terminal when you need to intervene deeply.

- ✅ PTY broker (own the master fd), raw I/O both directions
- ✅ Local API (`/health`, `/terminal` WS), token auth, loopback bind
- ✅ Scrollback ring buffer + reconnect replay
- ✅ Size-follow (exact clone) + mobile key bar
- ✅ PWA client, BYO-tunnel

> Story so far: "remote terminal." Phases below turn it into "agent control plane."

---

## Phase 1 — Hook Bridge  ▶ (the story-defining milestone)

The feature that changes what Remox *is*. Integrate Claude Code hooks so Remox
knows the agent lifecycle, not just the byte stream.

- ▶ **`hook-bridge`**: a tiny endpoint + installer that wires Claude Code hooks
  (`Stop`, `SubagentStop`, `Notification`, `PreToolUse`) to Remox.
- ▶ **`event-stream`**: a second WS channel (`/events`) emitting structured
  lifecycle events (`agent.idle`, `agent.needs_input`, `agent.permission_request`,
  `tool.pre`) alongside the raw terminal stream.
- ▶ **`session-state`**: Remox tracks a derived state machine
  (`running → waiting_human → idle`) from hook events, exposed in `/health`.

DoD: PWA shows a clear status badge ("Claude is waiting for you") driven by real
hook events, not screen-scraping. *This is the moment the framing becomes true.*

---

## Phase 2 — Approve from anywhere

Make the human-in-the-loop moment a one-tap action, the headline use case.

- ◻ **`push-notify`**: pluggable notifier (ntfy / Telegram / Web Push) fired on
  `agent.needs_input` / `permission_request`. BYO channel, like BYO tunnel.
- ◻ **`quick-action`**: structured Approve/Deny surfaced in the PWA from the
  permission event, mapped to the correct keystrokes into the PTY.
- ◻ **`action-log`**: local log of what was approved/denied and when.

DoD: phone buzzes → you read what Claude wants → tap Approve → done, without
opening the full terminal.

---

## Phase 3 — Make it real product-grade

- ◻ **`pwa-installable`**: bundle xterm (no CDN), Web App Manifest + service
  worker, offline shell, add-to-home-screen.
- ◻ **`session-history`**: read Claude Code transcript (`transcript_path`) to
  render a clean chat-style view of the conversation, separate from raw terminal.
- ◻ **`multi-session`**: more than one terminal/agent session, switchable in PWA.

---

## Phase 4 — Open the architecture (deliver the "multi-agent later" promise)

- ◻ **`agent-adapter`**: formalize the interface Phase 1 implied. Claude Code is
  the first adapter; document how to write one (Codex, Aider, Gemini CLI).
- ◻ **`remox-protocol`**: spec the `/events` + control protocol so other clients
  and agents can target it. (Optional path toward the "open standard" play.)

---

## Phase 5 — Distribution & trust

- ◻ **`vsix-release`** + CI smoke on Windows/macOS/Linux (node-pty native ABI).
- ◻ **`security-hardening`**: per-session tokens, rate-limit/lockout, optional
  read-only mode, audit log. (Prereq for any hosted offering.)
- ◻ (optional, Hwớng C) **`hosted-relay`**: E2E-encrypted convenience relay as
  the paid layer. Only after OSS traction.

---

## What to build next, concretely

**Phase 1 `hook-bridge` + `event-stream`.** It is the smallest change that
flips the narrative from "remote terminal" (commodity) to "agent control plane"
(yours). Everything after it compounds on the lifecycle events it produces.
