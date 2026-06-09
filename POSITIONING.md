# Remox — Positioning

## One line

**A control plane for your coding agent. Stop babysitting Claude Code — get
pinged the moment it needs you, approve from your phone, drop into the full
terminal only when you want to.**

## The shift in framing

Remox is **not** "a remote terminal." Remote access is the mechanism, not the
product. The product is about the *moments an autonomous agent needs a human* —
and removing the need to stare at a terminal waiting for them.

| Old framing (commodity) | Remox framing (agent-native) |
|---|---|
| "View your terminal remotely" | "Know the instant your agent needs you" |
| Streams bytes, you watch | Detects *human-in-the-loop moments*, signals you |
| Generic, anyone rebuilds it | Built around the agent lifecycle (hooks) |
| Terminal is the product | Terminal is the fallback for deep intervention |

## Who, first

**Claude Code users**, specifically. Not "developers who use terminals."

This focus is a *narrative and UX* decision, not an architectural lock-in:
- The **experience, examples, defaults, and docs** are Claude-Code-shaped:
  permission prompts, `Stop`/`Notification` hook events, approve/deny flows.
- The **architecture stays agent-agnostic** underneath (see ARCHITECTURE note):
  an "agent adapter" interface so adding Codex/Aider/Gemini later is a new
  adapter, not a rewrite. This makes "multi-agent later" a real promise.

Why Claude Code first: it has the clearest human-in-the-loop model (explicit
permission prompts + a hook system that *tells you* when it stops or needs
input). That is exactly the signal Remox is built to exploit — so the first
version is sharpest where the story is sharpest.

## What makes it defensible

Not the PTY plumbing (Microsoft gives that away via VS Code Tunnels; ngrok/
Tailscale solve the tunnel). The defensible parts:

1. **Agent-lifecycle awareness.** Remox understands *why* you'd look at the
   terminal (agent finished / needs approval / asked a question), via hooks —
   not just *that* there are bytes. Competitors stream; Remox *interprets*.
2. **Open + any-plan + self-hostable.** Anthropic's official Remote Control is
   Claude-only and gated to Max. Remox is OSS, works on any plan, you host it.
3. **A point of view on the agent loop**, embodied in the hook integration and
   the signal layer — the thing you (the author) actually understand deeply.

## Honest scope of the moat

The moat is *thin at first* and lives in interpretation + UX + community, not in
code nobody else can write. The strategy is to be first and best at the
*agent-control* framing while the commodity players stay in the *remote-access*
framing. Brand, docs, and developer trust are as much the moat as the code.

## Non-goals (kept from the MVP plan)

- Not a general cloud IDE, not a relay-as-a-service (yet), not E2E/pairing (yet).
- Not "remote shell for everything" in the *story* — even though the engine can
  run any command. We let the engine be general but tell a focused story.
