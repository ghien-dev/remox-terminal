# Architecture notes

This documents the one structural decision that makes the product story honest:
**the engine is agent-agnostic; "Claude Code first" lives in the experience
layer, not the core.** That's what makes "multi-agent later" a promise rather
than a future rewrite.

## Layers

```
┌─ Experience layer  (Claude-Code-shaped today) ───────────────┐
│  • PWA status badges, approve/deny wording                    │
│  • hook installer + event mapping for Claude Code             │  ← swappable per agent
│  • docs, defaults, examples                                   │
├─ Lifecycle layer   (agent-agnostic interface) ───────────────┤
│  • AgentAdapter: turns agent-specific signals into            │
│    canonical events: agent.running / waiting_human /          │
│    needs_input / permission_request / idle                    │  ← Phase 1 / Phase 4
│  • derived session state machine                              │
├─ Transport layer   (generic) ────────────────────────────────┤
│  • LocalServer: /health, /terminal (WS), /events (WS)         │
│  • token auth, loopback bind, ring buffer                     │
├─ Engine layer      (fully generic) ──────────────────────────┤
│  • PtyManager: owns PTY master, raw I/O, resize, fan-out      │  ← knows nothing about agents
└────────────────────────────────────────────────────────────────┘
```

### Why this split

- **Engine + Transport** already exist and are pure plumbing. They never mention
  Claude Code. They would happily mirror `bash`, `vim`, or any agent.
- **Lifecycle** is where agent meaning is introduced — but behind a single
  `AgentAdapter` interface. The Claude Code adapter maps its hooks
  (`Stop` / `Notification` / `PreToolUse` / `SubagentStop`) onto canonical
  events. A future Codex/Aider/Gemini adapter maps *their* signals onto the same
  canonical events. Nothing above the adapter changes.
- **Experience** is intentionally Claude-Code-shaped now (sharp story, concrete
  demo). Generalizing later means adding adapters + a little UI conditionalization,
  not touching the engine.

## The AgentAdapter contract (target, Phase 1 → Phase 4)

```ts
interface AgentEvent {
  type: "running" | "waiting_human" | "needs_input"
      | "permission_request" | "idle" | "tool_pre";
  detail?: { prompt?: string; tool?: string; options?: string[] };
  at: number;
}

interface AgentAdapter {
  id: string;                       // "claude-code"
  // Wire up the agent's native signals (e.g. install hooks) and emit canonical events.
  start(emit: (e: AgentEvent) => void): Promise<void>;
  stop(): Promise<void>;
  // Map a canonical action (approve/deny/answer) to bytes for the PTY.
  encodeAction(action: { kind: "approve" | "deny" | "answer"; value?: string }): Buffer;
}
```

The first implementation is `ClaudeCodeAdapter`. Writing a second adapter is the
entire cost of supporting another agent — by design.

## What is NOT abstracted (on purpose)

- The PTY/terminal mechanism: every agent runs in a shell, so the engine stays
  single and generic.
- The tunnel/auth boundary: that's the user's, not ours, regardless of agent.
