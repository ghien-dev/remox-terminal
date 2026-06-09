# Security model

**Read this before exposing Remox to the internet.**

Remox lets a remote device **type arbitrary input into a shell on your machine**.
That shell has your user's full privileges and filesystem access. Treat the
exposed endpoint as equivalent to handing someone an SSH session.

## What Remox does and does not protect

- **Binds to `127.0.0.1` only.** The local API is never on `0.0.0.0`. Traffic
  must go through a tunnel **you** set up. This is intentional: it forces the
  security boundary to be your tunnel, which you control.
- **Token on every connection.** Every `/terminal` WebSocket handshake requires
  the auth token (query `?token=` or header `x-remox-token`), compared in
  constant time. A missing/wrong token is rejected at handshake.
- **The token is defense-in-depth, NOT real authentication.** It exists to
  prevent accidents — e.g. you expose the port but forget to configure auth at
  the tunnel. It is a single shared secret with no rotation policy, no rate
  limiting, and (in transit) only as confidential as your tunnel's TLS. Do not
  rely on it alone.

## What you MUST do

1. **Put real authentication in front of the tunnel.** Examples:
   - **Cloudflare Tunnel + Cloudflare Access** (email OTP / SSO / device posture).
   - **Tailscale** with ACLs restricting who/what can reach the service.
   Do not put the raw endpoint on the public internet behind only the token.
2. **Use TLS end-of-tunnel.** Cloudflare/Tailscale/ngrok terminate HTTPS for you;
   always connect the PWA over `wss://`, never `ws://` across the internet.
3. **Regenerate the token if it leaks.** `Remox: Regenerate Auth Token`
   invalidates existing remote sessions immediately.
4. **Avoid token-in-URL logging.** The PWA can send the token via the
   `x-remox-token` header instead of the query string; prefer that if your tunnel
   logs query strings.

## Threat model (MVP)

| Threat | Mitigation | Residual risk |
|---|---|---|
| Port accidentally public | loopback bind + token tripwire | token brute force if no tunnel auth → **add tunnel auth** |
| Token sniffed in transit | TLS at tunnel | depends on your tunnel config |
| Token leaked (logs, screenshot) | regenerate command | window before you notice |
| Malicious input from a paired device | none — full shell access by design | device compromise = machine compromise |
| Output containing secrets read remotely | none — that's the feature | shoulder-surfing / device theft |

## Explicitly NOT in the MVP

- End-to-end encryption (the tunnel operator can, in principle, see plaintext
  unless you use an E2E tunnel).
- Per-session or short-lived tokens, pairing, device revocation/audit logs.
- A read-only / approve-only restricted mode.
- Rate limiting and lockout on repeated bad tokens.

These are candidates for a hardened release. Until then: **tunnel auth is
mandatory, not optional.**

## Reporting

Found a vulnerability? Open a private security advisory rather than a public
issue.
