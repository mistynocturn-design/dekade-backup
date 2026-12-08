import { createSession, isOwner, sha256, SECTIONS, VISIBILITIES } from "../modules/auth.js";

const clean = (value, max) => String(value ?? "").slice(0, max);
const SETTINGS = ["image_base"];
const DATA_MAX = 300000; // 글자 수. 읽을 때 한 번에 1MiB를 넘지 않도록 정한 한도

async function requireOwner(ctx, token) {
  if (!(await isOwner(ctx, token))) ctx.fail("AUTH_REQUIRED", "오너 로그인이 필요합니다. 다시 접속해 주세요.");
}

async function ownerHash(ctx) {
  const { rows } = await ctx.sql`SELECT value FROM site_settings WHERE key = 'owner_hash'`;
  return rows[0]?.value ?? null;
}

// 구조화 데이터(JSON 문자열: 인물 정보, 대화 기록) 검사: 객체여야 하고 크기 제한을 넘지 않아야 한다.
function cleanData(ctx, value) {
  if (value == null || value === "") return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text.length > DATA_MAX) ctx.fail("INVALID_REQUEST", "문서가 너무 깁니다. 대화를 나눠서 저장해 주세요.");
  let parsed;
  try { parsed = JSON.parse(text); } catch { ctx.fail("INVALID_REQUEST", "문서 데이터 형식이 올바르지 않습니다."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) ctx.fail("INVALID_REQUEST", "문서 데이터 형식이 올바르지 않습니다.");
  return text;
}

// 조각으로 나눠 올려 둔 글을 합쳐서 꺼낸다. (요청 하나는 약 64KB까지만 받을 수 있다)
async function takeStaged(ctx, ref, max) {
  const id = clean(ref?.id, 60);
  const n = Number(ref?.parts);
  if (!/^[\w-]{8,60}$/.test(id) || !Number.isInteger(n) || n < 1 || n > 60) ctx.fail("INVALID_REQUEST", "나눠 올린 내용을 확인할 수 없습니다. 다시 저장해 주세요.");
  const { rows } = await ctx.sql`SELECT idx, part FROM entry_staging WHERE upload = ${id} ORDER BY idx ASC`;
  if (rows.length !== n || rows.some((r, i) => r.idx !== i)) ctx.fail("INVALID_REQUEST", "나눠 올린 내용이 일부 빠졌습니다. 다시 저장해 주세요.");
  await ctx.sql`DELETE FROM entry_staging WHERE upload = ${id}`;
  const text = rows.map((r) => r.part).join("");
  if (text.length > max) ctx.fail("INVALID_REQUEST", "문서가 너무 깁니다. 대화를 나눠서 저장해 주세요.");
  return text;
}

// 조각 하나 올리기
export async function stage(ctx, { token, upload, idx, part } = {}) {
  await requireOwner(ctx, token);
  if (typeof upload !== "string" || !/^[\w-]{8,60}$/.test(upload)) ctx.fail("INVALID_REQUEST", "올리기 번호가 올바르지 않습니다.");
  if (!Number.isInteger(idx) || idx < 0 || idx >= 60) ctx.fail("INVALID_REQUEST", "조각 번호가 올바르지 않습니다.");
  if (typeof part !== "string" || part.length > 50000) ctx.fail("INVALID_REQUEST", "조각이 너무 큽니다.");
  await ctx.sql`INSERT OR REPLACE INTO entry_staging (upload, idx, part, created_at) VALUES (${upload}, ${idx}, ${part}, ${ctx.now})`;
  return { ok: true };
}

// 처음 한 번: 아직 비밀번호가 없을 때만 설정할 수 있다.
export async function setup(ctx, { password } = {}) {
  if (await ownerHash(ctx)) ctx.fail("ACCESS_DENIED", "이미 비밀번호가 설정되어 있습니다.");
  if (typeof password !== "string" || password.length < 8 || password.length > 200) {
    ctx.fail("INVALID_REQUEST", "비밀번호는 8자 이상이어야 합니다.");
  }
  const hash = await ctx.passwords.hash(password);
  await ctx.sql`INSERT INTO site_settings (key, value) VALUES ('owner_hash', ${hash})`;
  return { ok: true, token: await createSession(ctx) };
}

// 틀린 비밀번호는 오류로 던지지 않고 값으로 돌려준다 (실패 횟수 제한이 되돌려지지 않도록).
export async function login(ctx, { password } = {}) {
  const hash = await ownerHash(ctx);
  if (!hash) return { ok: false, message: "아직 비밀번호가 설정되지 않았습니다." };
  if (typeof password !== "string" || !password) return { ok: false, message: "비밀번호를 입력해 주세요." };
  const ok = await ctx.passwords.verify(password, hash, "owner-login");
  if (!ok) return { ok: false, message: "비밀번호가 맞지 않습니다." };
  return { ok: true, token: await createSession(ctx) };
}

export async function logout(ctx, { token } = {}) {
  if (typeof token === "string" && token) {
    await ctx.sql`DELETE FROM owner_sessions WHERE token_hash = ${await sha256(token)}`;
  }
  return true;
}

// 나루 계정 소유자(관리자 로그인)만: 비밀번호를 잊었거나 로그인이 막혔을 때의 비상 통로
export async function ownerSession(ctx) {
  if (!ctx.owner) ctx.fail("ACCESS_DENIED", "사이트 주인만 사용할 수 있습니다.");
  return { ok: true, token: await createSession(ctx) };
}

export async function resetPassword(ctx, { password } = {}) {
  if (!ctx.owner) ctx.fail("ACCESS_DENIED", "사이트 주인만 사용할 수 있습니다.");
  if (typeof password !== "string" || password.length < 8 || password.length > 200) {
    ctx.fail("INVALID_REQUEST", "비밀번호는 8자 이상이어야 합니다.");
  }
  const hash = await ctx.passwords.hash(password);
  await ctx.sql`INSERT OR REPLACE INTO site_settings (key, value) VALUES ('owner_hash', ${hash})`;
  await ctx.sql`DELETE FROM owner_sessions`;
  return { ok: true, token: await createSession(ctx) };
}

export async function changePassword(ctx, { token, oldPassword, newPassword } = {}) {
  await requireOwner(ctx, token);
  const hash = await ownerHash(ctx);
  if (!hash || typeof oldPassword !== "string" || !(await ctx.passwords.verify(oldPassword, hash, "owner-login"))) {
    return { ok: false, message: "현재 비밀번호가 맞지 않습니다." };
  }
  if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 200) {
    return { ok: false, message: "새 비밀번호는 8자 이상이어야 합니다." };
  }
  const next = await ctx.passwords.hash(newPassword);
  await ctx.sql`UPDATE site_settings SET value = ${next} WHERE key = 'owner_hash'`;
  await ctx.sql`DELETE FROM owner_sessions`;
  return { ok: true, token: await createSession(ctx) };
}

// 사이트 설정 (이미지 기준 주소 등)
export async function setSetting(ctx, { token, key, value } = {}) {
  await requireOwner(ctx, token);
  if (!SETTINGS.includes(key)) ctx.fail("INVALID_REQUEST", "알 수 없는 설정입니다.");
  const v = clean(value, 300).trim();
  if (v && !/^https?:\/\/\S+$/.test(v) && !/^\/\S*$/.test(v)) {
    ctx.fail("INVALID_REQUEST", "주소는 https:// 로 시작해야 합니다. (비우면 이 사이트의 파일을 씁니다)");
  }
  await ctx.sql`INSERT OR REPLACE INTO site_settings (key, value) VALUES (${key}, ${v})`;
  return { ok: true };
}

export async function save(ctx, a = {}) {
  await requireOwner(ctx, a.token);
  const section = clean(a.section, 32);
  if (!SECTIONS.includes(section)) ctx.fail("INVALID_REQUEST", "분류가 올바르지 않습니다.");
  const title = clean(a.title, 200).trim();
  if (!title) ctx.fail("INVALID_REQUEST", "제목을 입력해 주세요.");
  const visibility = VISIBILITIES.includes(a.visibility) ? a.visibility : "owner";
  const dataText = a.dataUpload ? await takeStaged(ctx, a.dataUpload, DATA_MAX) : a.data;
  const bodyText = a.bodyUpload ? await takeStaged(ctx, a.bodyUpload, 200000) : a.body;
  const row = {
    date: clean(a.date, 32),
    tags: clean(a.tags, 500),
    category: clean(a.category, 40).trim(),
    summary: clean(a.summary, 500),
    cover: clean(a.cover, 500),
    fields: clean(a.fields, 8000),
    body: clean(bodyText, 200000),
    data: cleanData(ctx, dataText),
    order: Number.isInteger(a.sortOrder) ? a.sortOrder : 0,
  };

  let lockHash = "";
  let existing = null;
  if (Number.isInteger(a.id)) {
    existing = (await ctx.sql`SELECT id, lock_hash FROM entries WHERE id = ${a.id}`).rows[0] ?? null;
    if (!existing) ctx.fail("NOT_FOUND", "수정할 문서를 찾을 수 없습니다.");
    lockHash = existing.lock_hash;
  }
  if (visibility === "locked") {
    if (typeof a.lockPassword === "string" && a.lockPassword) {
      if (a.lockPassword.length < 4 || a.lockPassword.length > 200) {
        ctx.fail("INVALID_REQUEST", "열람 비밀번호는 4자 이상이어야 합니다.");
      }
      lockHash = await ctx.passwords.hash(a.lockPassword);
    } else if (!lockHash) {
      ctx.fail("INVALID_REQUEST", "비밀번호 공개 문서는 열람 비밀번호가 필요합니다.");
    }
  } else {
    lockHash = "";
  }

  if (existing) {
    await ctx.sql`UPDATE entries SET section = ${section}, title = ${title}, entry_date = ${row.date},
      tags = ${row.tags}, category = ${row.category}, summary = ${row.summary}, cover = ${row.cover}, fields = ${row.fields},
      body = ${row.body}, data = ${row.data}, visibility = ${visibility}, lock_hash = ${lockHash},
      sort_order = ${row.order}, updated_at = ${ctx.now} WHERE id = ${existing.id}`;
    return { id: existing.id };
  }
  const { rows } = await ctx.sql`INSERT INTO entries
    (section, title, entry_date, tags, category, summary, cover, fields, body, data, visibility, lock_hash, sort_order, created_at, updated_at)
    VALUES (${section}, ${title}, ${row.date}, ${row.tags}, ${row.category}, ${row.summary}, ${row.cover}, ${row.fields},
      ${row.body}, ${row.data}, ${visibility}, ${lockHash}, ${row.order}, ${ctx.now}, ${ctx.now}) RETURNING id`;
  return { id: rows[0].id };
}

export async function remove(ctx, { token, id } = {}) {
  await requireOwner(ctx, token);
  if (!Number.isInteger(id)) ctx.fail("INVALID_REQUEST", "문서 번호가 올바르지 않습니다.");
  await ctx.sql`DELETE FROM entries WHERE id = ${id}`;
  return true;
}

// 백업 파일에서 복원: 같은 번호의 문서는 덮어쓴다. 한 번에 10개까지.
// 큰 문서는 data/body 대신 dataUpload/bodyUpload(나눠 올린 조각)로 받는다.
export async function importRows(ctx, { token, rows } = {}) {
  await requireOwner(ctx, token);
  if (!Array.isArray(rows) || rows.length > 10) ctx.fail("INVALID_REQUEST", "한 번에 10개까지 복원할 수 있습니다.");
  let n = 0;
  for (const r of rows) {
    if (!r || !Number.isInteger(r.id) || !SECTIONS.includes(r.section) || !r.title) continue;
    const visibility = VISIBILITIES.includes(r.visibility) ? r.visibility : "owner";
    const dataText = r.dataUpload ? await takeStaged(ctx, r.dataUpload, DATA_MAX) : r.data;
    const bodyText = r.bodyUpload ? await takeStaged(ctx, r.bodyUpload, 200000) : r.body;
    await ctx.sql`INSERT OR REPLACE INTO entries
      (id, section, title, entry_date, tags, category, summary, cover, fields, body, data, visibility, lock_hash, sort_order, created_at, updated_at)
      VALUES (${r.id}, ${r.section}, ${clean(r.title, 200)}, ${clean(r.entry_date, 32)}, ${clean(r.tags, 500)},
        ${clean(r.category, 40)},
        ${clean(r.summary, 500)}, ${clean(r.cover, 500)}, ${clean(r.fields, 8000)}, ${clean(bodyText, 200000)},
        ${cleanData(ctx, dataText)},
        ${visibility}, ${visibility === "locked" ? clean(r.lock_hash, 400) : ""},
        ${Number.isInteger(r.sort_order) ? r.sort_order : 0},
        ${Number.isInteger(r.created_at) ? r.created_at : ctx.now}, ${ctx.now})`;
    n++;
  }
  return { imported: n };
}
