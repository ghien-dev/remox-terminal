import * as crypto from "crypto";

/**
 * Token auth for the local Remox API.
 *
 * Scope note (see SECURITY.md): this token is a *defense-in-depth* measure to
 * prevent accidents (e.g. exposing the port without setting auth at the tunnel
 * layer). It is NOT a substitute for real authentication. The real auth boundary
 * is the user's tunnel (Cloudflare Access / Tailscale ACL / etc.).
 */

/** Generate a URL-safe random token (~256 bits of entropy). */
export function generateToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Constant-time comparison to avoid leaking length/contents via timing. */
export function verifyToken(provided: string | undefined | null, expected: string): boolean {
  if (typeof provided !== "string" || provided.length === 0) {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // timingSafeEqual requires equal length; guard with a length check that is
  // itself not timing-sensitive in a way that matters here (lengths are public).
  if (a.length !== b.length) {
    // Still do a comparison to keep timing roughly stable.
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
