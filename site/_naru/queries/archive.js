import { isOwner } from "../modules/auth.js";

const LIST_COLS = "id, section, title, entry_date, tags, cover, visibility, summary, category, sort_order";
const DEFAULT_IMAGE_BASE = "https://mistynocturn-design.github.io/dekade-archive/";

export async function status(ctx, { token } = {}) {
  const { rows } = await ctx.sql`SELECT key, value FROM site_settings WHERE key IN ('owner_hash', 'image_base')`;
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    hasPassword: "owner_hash" in map,
    owner: await isOwner(ctx, token),
    imageBase: "image_base" in map ? map.image_base : DEFAULT_IMAGE_BASE,
  };
}

// 탭마다 보이는 문서 수 (오너가 아니면 전체 공개·비밀번호 문서만 센다)
export async function counts(ctx, { token } = {}) {
  const owner = await isOwner(ctx, token);
  const { rows } = owner
    ? await ctx.sql`SELECT section, COUNT(*) AS n FROM entries GROUP BY section`
    : await ctx.sql`SELECT section, COUNT(*) AS n FROM entries
        WHERE visibility IN ('public', 'locked') GROUP BY section`;
  const out = {};
  for (const r of rows) out[r.section] = r.n;
  return out;
}

// 게시판 번호: 인물은 정렬 순서, 나머지는 날짜가 이른 순서. 비공개 문서도 번호를 차지한다.
const rankKey = (section, r) => (section === "characters"
  ? [r.sort_order, 0, r.id]
  : [0, r.entry_date || "", r.id]);

function numbering(section, rows) {
  const sorted = [...rows].sort((a, b) => {
    const x = rankKey(section, a), y = rankKey(section, b);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
  return new Map(sorted.map((r, i) => [r.id, i + 1]));
}

export async function list(ctx, { section, token } = {}) {
  if (typeof section !== "string") ctx.fail("INVALID_REQUEST", "섹션이 올바르지 않습니다.");
  const owner = await isOwner(ctx, token);
  const { rows: all } = await ctx.sql(`SELECT ${LIST_COLS} FROM entries WHERE section = ? LIMIT 1000`, [section]);
  const no = numbering(section, all);
  const shown = owner ? all : all.filter((r) => r.visibility === "public" || r.visibility === "locked");
  shown.sort((a, b) => (section === "characters"
    ? (a.sort_order - b.sort_order) || (a.id - b.id)
    : (b.entry_date || "").localeCompare(a.entry_date || "") || (b.id - a.id)));
  // 비밀번호 문서는 제목과 날짜만 보여 준다.
  return shown.map((r) => {
    const { sort_order, ...row } = r;
    const out = { ...row, no: no.get(r.id) };
    return r.visibility === "locked" && !owner ? { ...out, summary: "", cover: "", tags: "" } : out;
  });
}

async function rankOf(ctx, row) {
  const { rows } = await ctx.sql(
    `SELECT id, entry_date, sort_order FROM entries WHERE section = ? LIMIT 1000`, [row.section]);
  return numbering(row.section, rows).get(row.id) ?? null;
}

export async function get(ctx, { id, token, password } = {}) {
  if (!Number.isInteger(id)) ctx.fail("INVALID_REQUEST", "문서 번호가 올바르지 않습니다.");
  const owner = await isOwner(ctx, token);
  const [row] = (await ctx.sql`SELECT * FROM entries WHERE id = ${id}`).rows;
  if (!row || (row.visibility === "owner" && !owner)) {
    ctx.fail("NOT_FOUND", "없거나 열람할 수 없는 문서입니다.");
  }
  const no = await rankOf(ctx, row);
  if (row.visibility === "locked" && !owner) {
    if (typeof password !== "string" || !password) {
      return { locked: true, id: row.id, no, section: row.section, title: row.title, entry_date: row.entry_date, category: row.category };
    }
    const ok = await ctx.passwords.verify(password, row.lock_hash, `entry:${row.id}`);
    if (!ok) ctx.fail("ACCESS_DENIED", "비밀번호가 맞지 않습니다.");
  }
  const { lock_hash, ...rest } = row;
  return { ...rest, no, hasLock: !!lock_hash };
}

// 백업: 오너만. 한 번에 돌려주는 양이 1MiB를 넘지 않도록 문서 크기를 보고 끊어 읽는다.
// (한글은 글자당 3바이트라 글자 수 25만 안팎에서 끊는다.) 빈 목록이 오면 끝이다.
export async function exportAll(ctx, { token, after } = {}) {
  if (!(await isOwner(ctx, token))) ctx.fail("AUTH_REQUIRED", "오너 로그인이 필요합니다.");
  const from = Number.isInteger(after) ? after : 0;
  const { rows: sizes } = await ctx.sql`SELECT id, length(data) + length(body) + length(fields) AS n FROM entries
    WHERE id > ${from} ORDER BY id ASC LIMIT 40`;
  const ids = [];
  let total = 0;
  for (const s of sizes) {
    if (ids.length && total + (s.n || 0) > 250000) break;
    ids.push(s.id);
    total += s.n || 0;
  }
  if (!ids.length) return [];
  const { rows } = await ctx.sql(
    `SELECT * FROM entries WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY id ASC`, ids);
  return rows;
}
