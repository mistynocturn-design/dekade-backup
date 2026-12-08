// 오너 세션 도우미: 토큰은 해시로만 저장한다.
const DAY = 86400000;

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isOwner(ctx, token) {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return false;
  const hash = await sha256(token);
  const { rows } = await ctx.sql`SELECT expires_at FROM owner_sessions WHERE token_hash = ${hash}`;
  return rows.length > 0 && rows[0].expires_at > ctx.now;
}

export async function createSession(ctx) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  await ctx.sql`DELETE FROM owner_sessions WHERE expires_at < ${ctx.now}`;
  await ctx.sql`INSERT INTO owner_sessions (token_hash, expires_at)
    VALUES (${await sha256(token)}, ${ctx.now + 30 * DAY})`;
  return token;
}

export const SECTIONS = [
  "world", "characters", "archive", "roleplay", "gallery",
  "writings", "checklist", "twitter", "trpg",
];
export const VISIBILITIES = ["public", "locked", "owner"];
