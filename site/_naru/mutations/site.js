import { isOwner } from "../modules/auth.js";

const LIMITS = { home: 6000, bgm: 90000, categories: 6000 };

async function requireOwner(ctx, token) {
  if (!(await isOwner(ctx, token))) ctx.fail("AUTH_REQUIRED", "오너 로그인이 필요합니다. 다시 접속해 주세요.");
}

function checkJson(ctx, key, value) {
  if (!(key in LIMITS)) ctx.fail("INVALID_REQUEST", "알 수 없는 설정입니다.");
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text.length > LIMITS[key]) ctx.fail("INVALID_REQUEST", "설정이 너무 큽니다.");
  let parsed;
  try { parsed = JSON.parse(text); } catch { ctx.fail("INVALID_REQUEST", "설정 형식이 올바르지 않습니다."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) ctx.fail("INVALID_REQUEST", "설정 형식이 올바르지 않습니다.");
  return text;
}

// 대문(home)·BGM(bgm)·카테고리(categories) 설정 저장: 오너만
export async function saveSetting(ctx, { token, key, value } = {}) {
  await requireOwner(ctx, token);
  const text = checkJson(ctx, key, value);
  await ctx.sql`INSERT OR REPLACE INTO site_settings (key, value) VALUES (${key}, ${text})`;
  return { ok: true };
}

// 백업 파일에서 설정 복원: 오너만
export async function restoreSettings(ctx, { token, settings } = {}) {
  await requireOwner(ctx, token);
  if (!settings || typeof settings !== "object") ctx.fail("INVALID_REQUEST", "설정 데이터가 올바르지 않습니다.");
  let n = 0;
  for (const key of ["home", "bgm", "categories"]) {
    if (typeof settings[key] !== "string" || !settings[key]) continue;
    const text = checkJson(ctx, key, settings[key]);
    await ctx.sql`INSERT OR REPLACE INTO site_settings (key, value) VALUES (${key}, ${text})`;
    n++;
  }
  const base = settings.image_base;
  if (typeof base === "string" && base.length <= 300 && (base === "" || /^https?:\/\/\S+$/.test(base))) {
    await ctx.sql`INSERT OR REPLACE INTO site_settings (key, value) VALUES ('image_base', ${base})`;
    n++;
  }
  return { restored: n };
}
