// 읽기 전용 정적 백업용 "나루 SDK 대체품".
// index.html 의 importmap 이 나루 SDK 주소를 이 파일로 바꿔 주므로, 사이트 코드(js/*.js)는 나루에서 받은 그대로 두고도
// 서버 대신 data/backup.json (사이트의 '전체 백업 (.json)' 파일) 을 읽어서 똑같이 동작한다.
// 이 백업 사이트는 보기 전용이다. 글 저장·수정은 모두 거절한다. 공개 범위와 상관없이 모든 글을 보여 준다.

const DATA_URL = new URL("../data/backup.json", import.meta.url);

function fail(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}
const READ_ONLY = () => fail("ACCESS_DENIED", "읽기 전용 백업 사이트입니다. 글은 고칠 수 없어요.");

let cache = null;
function load() {
  if (!cache) {
    cache = fetch(DATA_URL).then(async (r) => {
      if (!r.ok) throw fail("NOT_FOUND", "백업 데이터(data/backup.json)를 찾지 못했습니다.");
      return prepare(await r.json());
    });
  }
  return cache;
}

function prepare(d) {
  const rows = (Array.isArray(d?.rows) ? d.rows : []).map((r) => ({
    ...r,
    entry_date: r.entry_date || "", tags: r.tags || "", category: r.category || "", summary: r.summary || "", cover: r.cover || "",
    fields: r.fields || "", body: r.body || "", data: r.data || "", sort_order: Number.isFinite(r.sort_order) ? r.sort_order : 0,
  }));
  const settings = {};
  for (const [k, v] of Object.entries(d?.settings || {})) {
    if (k === "image_base") continue;
    try { const p = JSON.parse(v); if (p && typeof p === "object" && !Array.isArray(p)) settings[k] = p; } catch { /* 설정 없음 */ }
  }
  const board = d?.rpBoard && typeof d.rpBoard === "object" ? d.rpBoard : { katia: "", dietrich: "" };
  const rpPosts = (Array.isArray(d?.rpPosts) ? d.rpPosts : []).slice().sort((a, b) => a.id - b.id);
  return { rows, byId: new Map(rows.map((r) => [r.id, r])), settings, board, rpPosts };
}

/* ───────── 서버(_naru/queries/archive.js)와 같은 번호 매기기·목록 ───────── */
const byOrder = (section) => section === "characters" || section === "world";
const rankKey = (section, r) => (byOrder(section) ? [r.sort_order, 0, r.id] : [0, r.entry_date || "", r.id]);
function numbering(section, rows) {
  const sorted = [...rows].sort((a, b) => {
    const x = rankKey(section, a), y = rankKey(section, b);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
  return new Map(sorted.map((r, i) => [r.id, i + 1]));
}
const parseObj = (text) => {
  try { const p = JSON.parse(text || ""); if (p && typeof p === "object" && !Array.isArray(p)) return p; } catch { /* 예전 글 */ }
  return {};
};
const writingMeta = (r) => {
  const d = parseObj(r.data);
  return {
    series: String(d.series || "").slice(0, 100), ep: Number.isFinite(d.ep) ? d.ep : null, src: String(d.src || "").slice(0, 500),
    img: r.body.includes("<img") || r.body.includes("!["),
  };
};
const checkMeta = (r) => {
  const d = parseObj(r.data);
  return {
    author: String(d.author || "").slice(0, 40), count: Number.isFinite(d.count) ? d.count : null, approx: d.approx === true,
    mode: d.mode === "solo" ? "solo" : d.mode === "pair" ? "pair" : "", status: d.status === "todo" ? "todo" : "done",
  };
};

const queries = {
  "archive:status": async () => ({ hasPassword: true, owner: false, imageBase: "" }),

  "archive:counts": async () => {
    const { rows } = await load();
    const out = {};
    for (const r of rows) out[r.section] = (out[r.section] || 0) + 1;
    return out;
  },

  "archive:list": async ({ section } = {}) => {
    if (typeof section !== "string") throw fail("INVALID_REQUEST", "섹션이 올바르지 않습니다.");
    const { rows } = await load();
    const all = rows.filter((r) => r.section === section);
    const no = numbering(section, all);
    const shown = [...all].sort((a, b) => (byOrder(section)
      ? (a.sort_order - b.sort_order) || (a.id - b.id)
      : (b.entry_date || "").localeCompare(a.entry_date || "") || (b.id - a.id)));
    return shown.map((r) => {
      const out = { id: r.id, section: r.section, title: r.title, entry_date: r.entry_date, tags: r.tags, cover: r.cover,
        visibility: r.visibility, summary: r.summary, category: r.category, no: no.get(r.id) };
      if (section === "writings") out.w = writingMeta(r);
      if (section === "checklist") out.ck = checkMeta(r);
      return out;
    });
  },

  "archive:get": async ({ id } = {}) => {
    if (!Number.isInteger(id)) throw fail("INVALID_REQUEST", "문서 번호가 올바르지 않습니다.");
    const { byId, rows } = await load();
    const row = byId.get(id);
    if (!row) throw fail("NOT_FOUND", "없거나 열람할 수 없는 문서입니다.");
    const no = numbering(row.section, rows.filter((r) => r.section === row.section)).get(row.id) ?? null;
    const { lock_hash, ...rest } = row;
    return { ...rest, no, hasLock: false };
  },

  "site:settings": async () => {
    const { settings } = await load();
    return { home: settings.home || null, bgm: settings.bgm || null, categories: settings.categories || null, worldhub: settings.worldhub || null, mediamap: settings.mediamap || null };
  },

  "rp:stats": async () => {
    const { rpPosts } = await load();
    const m = new Map();
    for (const p of rpPosts) {
      const s = m.get(p.entry_id) || { id: p.entry_id, n: 0, last: 0, at: 0 };
      s.n++; s.last = Math.max(s.last, p.id); s.at = Math.max(s.at, p.created_at || 0);
      m.set(p.entry_id, s);
    }
    return [...m.values()];
  },
  "rp:posts": async ({ id, after } = {}) => {
    const { rpPosts } = await load();
    const from = Number.isInteger(after) ? after : 0;
    return { posts: rpPosts.filter((p) => p.entry_id === id && p.id > from), done: true, ownerPw: false };
  },
  "rp:stat": async ({ id } = {}) => {
    const { rpPosts } = await load();
    const list = rpPosts.filter((p) => p.entry_id === id);
    return { n: list.length, last: list.reduce((m, p) => Math.max(m, p.id), 0), upd: list.reduce((m, p) => Math.max(m, p.updated_at || 0), 0) };
  },
  "rp:board": async () => {
    const { board } = await load();
    return { katia: String(board.katia || ""), dietrich: String(board.dietrich || "") };
  },
};

// 로그인·비밀번호 확인은 오류 대신 값으로 거절한다 (사이트가 그렇게 받도록 만들어져 있다).
const softDeny = new Set(["archive:login", "rp:check", "archive:setup"]);

async function run(table, name, args) {
  const fn = table[name];
  if (!fn) throw READ_ONLY();
  return fn(args || {});
}

const deep = () => new Proxy(function () {}, { get: () => deep(), apply: () => Promise.reject(READ_ONLY()) });

export function createNaru() {
  const base = {
    query: (name, args) => run(queries, name, args),
    mutate: async (name) => {
      if (softDeny.has(name)) return { ok: false, message: "읽기 전용 백업 사이트입니다." };
      throw READ_ONLY();
    },
  };
  return new Proxy(base, { get: (t, k) => (k in t ? t[k] : deep()) });
}
