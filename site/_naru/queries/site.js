import { isOwner } from "../modules/auth.js";

const KEYS = ["home", "bgm", "categories"];

function parse(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

// 누구나 읽는 사이트 설정: 대문(home), BGM 재생 목록(bgm), 게시판별 카테고리(categories)
export async function settings(ctx) {
  const { rows } = await ctx.sql`SELECT key, value FROM site_settings WHERE key IN ('home', 'bgm', 'categories')`;
  const out = { home: null, bgm: null, categories: null };
  for (const r of rows) if (KEYS.includes(r.key)) out[r.key] = parse(r.value);
  return out;
}

// 백업용: 오너만. 설정을 문자열 그대로 돌려준다.
export async function exportSettings(ctx, { token } = {}) {
  if (!(await isOwner(ctx, token))) ctx.fail("AUTH_REQUIRED", "오너 로그인이 필요합니다.");
  const { rows } = await ctx.sql`SELECT key, value FROM site_settings WHERE key IN ('home', 'bgm', 'categories', 'image_base')`;
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
