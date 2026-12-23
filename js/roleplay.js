// Roleplay(한줄역극란): 대화방 목록과 방명록 모양의 대화창.
// 말하는 사람은 카디아(왼쪽) · 디트리히(오른쪽) · 나레이션(가운데 줄글) 셋 중 하나.
// 대화방은 entries 의 한 문서(section = "roleplay"), 줄 하나하나는 rp_posts 에 따로 저장된다. (서버: _naru/*/rp.js)
// 글을 쓰고 고치려면 오너로 접속해 있거나 오너 비밀번호를 맞혀야 한다.
// 방문자에게는 아래에 Password 한 줄만 보이고, 맞히면 Roleplay 안에서는 열려 있다가 다른 탭으로 가면 다시 잠긴다.
// 열린 입력창에는 "완료" 단추가 있어 언제든 다시 닫을 수 있다.
import { h, imgUrl, pad } from "./util.js";

const WHO = { katia: "카디아", dietrich: "디트리히", narr: "나레이션" };
const KEYS = Object.keys(WHO);
const MAX = 3000;
const VIS = { public: "PUBLIC", locked: "LOCKED", owner: "SECRET" };

let ctx = null;
let rpPw = ""; // 비밀번호로 쓰기 권한을 얻었을 때 기억해 두는 오너 비밀번호 (메모리에만)
let closed = false; // 오너가 입력창을 일부러 닫아 둔 상태
let board = { katia: "", dietrich: "" }; // 모든 대화에서 쓰는 기본 프로필 사진

export function initRoleplay(c) {
  ctx = c;
  // Roleplay 를 벗어나면(World, Characters 등) 다시 잠근다.
  window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#/s/roleplay")) { rpPw = ""; closed = false; } });
}

const store = {
  get(k, d = "") { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
};
const two = (n) => String(n).padStart(2, "0");
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}`; };
const canWrite = () => !!(ctx.isOwner() || rpPw);
const writable = () => canWrite() && !closed;

/* ───────── 새 글 표시: 어디까지 읽었는지는 이 기기에만 기억한다 ───────── */
const readSeen = () => { try { const v = JSON.parse(store.get("dk_rp_seen", "{}")); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
function markSeen(id, last) {
  const s = readSeen();
  if ((s[id] || 0) >= last) return false;
  s[id] = last;
  store.set("dk_rp_seen", JSON.stringify(s));
  return true;
}

/* ───────── 대화상자·비밀번호·이미지 고르기 ───────── */
function modal(title, nodes, onClose, paper = false) {
  const overlay = document.getElementById("overlay");
  let done = false;
  const close = (quiet) => {
    if (done) return;
    done = true;
    overlay.replaceChildren();
    document.removeEventListener("keydown", onKey);
    if (!quiet) onClose?.();
  };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  const card = h("div", { class: "card" + (paper ? " pw-paper" : ""), role: "dialog", "aria-modal": "true", "aria-label": title },
    paper ? h("span", { class: "pw-tape", "aria-hidden": "true" }) : "",
    h("button", { class: "close", type: "button", "aria-label": "닫기", onclick: () => close() }, "×"),
    h("h2", {}, title), ...nodes);
  overlay.replaceChildren(h("div", { class: "modal", onmousedown: (ev) => { if (ev.target.classList.contains("modal")) close(); } }, card));
  card.querySelector("input")?.focus();
  return { close: () => close(true) };
}

// 줄 메모지 모양의 Password 창. 제목 말고는 아무 글도 없다.
function askPassword(note = "") {
  return new Promise((resolve) => {
    const pw = h("input", { type: "password", autocomplete: "current-password", "aria-label": "Password" });
    const msg = h("div", { class: "msg", "aria-live": "polite" }, note);
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const dlg = modal("Password", [
      h("form", { onsubmit: (ev) => {
        ev.preventDefault();
        if (!pw.value) return;
        dlg.close(); finish(pw.value);
      } }, pw, h("button", { class: "btn", type: "submit" }, "Enter"), msg),
    ], () => finish(null), true);
  });
}

// 오너로 접속해 있지 않으면 오너 비밀번호를 확인한다. (맞으면 Roleplay 를 벗어나기 전까지 기억)
async function ensurePw() {
  if (ctx.isOwner() || rpPw) return true;
  let note = "";
  for (;;) {
    const v = await askPassword(note);
    if (v == null) return false;
    const r = await ctx.m("rp:check", { password: v });
    if (r.ok) { rpPw = v; return true; }
    note = r.message || "비밀번호가 맞지 않습니다.";
  }
}

// 쓰기 요청 하나를 보낸다. call(extra) 는 서버 호출을 돌려주고, extra 에 비밀번호가 담겨 온다.
async function authed(call) {
  let forcePw = false;
  for (let i = 0; i < 4; i++) {
    const needPw = !ctx.isOwner() || forcePw;
    if (needPw && !rpPw && !(await ensurePw())) return null;
    const res = await call(needPw ? { password: rpPw } : {});
    if (res?.ok) return res;
    if (res?.needPassword && !needPw) { forcePw = true; continue; }
    if (!needPw) throw new Error(res?.message || "저장하지 못했어요.");
    rpPw = "";
  }
  return null;
}

// 이미지 고르기: 기존 이미지 메뉴(컴퓨터에서 올리기 / 깃헙에서 선택하기 / 주소 직접 넣기)가 그대로 뜬다.
function pickImage(onUrl) {
  const input = h("input", { type: "file", accept: "image/*", hidden: true });
  input.addEventListener("change", async () => {
    const f = input.files[0];
    input.value = "";
    if (!f) return;
    try { const r = await ctx.uploadMedia(f); onUrl(r.url); } catch (err) { ctx.toast(err.message || "이미지를 올리지 못했어요."); }
  });
  input.click();
}

// 작은 종이 사진: 흰 테두리, 살짝 기울기, 위에 붙인 테이프
function photo(who, url) {
  const u = imgUrl(url);
  const el = h("div", { class: `rp-photo ${who}` });
  const ph = h("div", { class: "rp-ph" + (u ? "" : " none") }, u ? "" : (WHO[who] || "?").slice(0, 1));
  if (u) ph.style.backgroundImage = `url('${u.replace(/'/g, "%27")}')`;
  el.append(ph);
  return el;
}

function visControls(vis0 = "owner", hasLock = false) {
  let vis = vis0;
  const lock = h("input", { type: "password", autocomplete: "new-password", placeholder: hasLock ? "비워 두면 기존 비밀번호 유지" : "4자 이상" });
  const lockLabel = h("label", {}, "열람 비밀번호", lock);
  lockLabel.hidden = vis !== "locked";
  const opts = [["public", "전체 공개 (PUBLIC)"], ["locked", "비밀번호 공개 (LOCKED)"], ["owner", "오너 전용 (SECRET)"]];
  const radios = h("div", { class: "radios" }, opts.map(([k, t]) => h("label", {},
    h("input", { type: "radio", name: "rpvis", value: k, checked: k === vis, onchange: () => { vis = k; lockLabel.hidden = vis !== "locked"; } }), t)));
  return { node: [h("label", {}, "공개 범위", radios), lockLabel], vis: () => vis, lock: () => lock.value || undefined };
}

function avatarRow(who, get, set, clearLabel) {
  const holder = h("span", { class: "rp-arow-ph" });
  const draw = () => holder.replaceChildren(photo(who, get()));
  draw();
  return h("div", { class: "rp-arow" }, holder, h("span", { class: "rp-arow-n" }, WHO[who]),
    h("button", { type: "button", class: "btn ghost small", onclick: () => pickImage((u) => { set(u); draw(); }) }, "사진 고르기"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => { set(""); draw(); } }, clearLabel));
}

/* ───────── 새 대화 ───────── */
export function rpNewButton() {
  return h("button", { type: "button", class: "btn ghost small rp-new", onclick: startNew }, "+ 새 대화");
}

async function startNew() {
  if (!(await ensurePw())) return;
  const title = h("input", { type: "text", maxlength: 200, placeholder: "대화 제목 (예: 첫 만남)", "aria-label": "대화 제목" });
  const vc = visControls("owner", false);
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  const go = h("button", { class: "btn", type: "submit" }, "만들기");
  const dlg = modal("새 대화", [
    h("p", {}, "제목과 공개 범위는 나중에 대화방의 “대화 설정”에서 언제든 고칠 수 있어요."),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      if (!title.value.trim()) { msg.textContent = "제목을 입력해 주세요."; return; }
      go.disabled = true; msg.textContent = "만드는 중…";
      try {
        const res = await authed((x) => ctx.m("rp:create", { title: title.value, visibility: vc.vis(), lockPassword: vc.lock(), ...x }));
        if (!res) { go.disabled = false; msg.textContent = ""; return; }
        dlg.close(); ctx.toast("새 대화를 만들었습니다.");
        await ctx.changed(); ctx.go(`#/s/roleplay/${res.id}`);
      } catch (err) { msg.textContent = ctx.describeError(err); go.disabled = false; }
    } }, h("label", {}, "제목", title), ...vc.node, go, msg),
  ]);
}

/* ───────── 목록 ───────── */
export async function rpStatsLoad() {
  try { return await ctx.q("rp:stats"); } catch { return []; }
}

export function rpListBody(shown, { activeId, markFor, stats }) {
  const st = new Map((stats || []).map((s) => [s.id, s]));
  const seen = readSeen();
  return h("ul", { class: "rows" }, shown.map((e) => {
    const s = st.get(e.id);
    const unread = !!s && s.n > 0 && s.last > (seen[e.id] || 0);
    return h("li", {}, h("a", { class: "row" + (e.id === activeId ? " active" : ""), href: `#/s/roleplay/${e.id}` },
      h("span", { class: "no" }, `#${pad(e.no, 3)}`),
      h("span", { class: "ttl" }, e.title, markFor(e.visibility),
        unread ? h("span", { class: "rp-dot", title: "새 글이 있어요", role: "img", "aria-label": "새 글이 있어요" }) : "",
        h("small", {}, s ? `${s.n}개의 글` : "아직 글이 없어요")),
      h("span", { class: "date" }, e.entry_date || "")));
  }));
}

/* ───────── 대화창 ───────── */
function parseThread(text) {
  let d = {};
  try { const p = JSON.parse(text || ""); if (p && typeof p === "object" && !Array.isArray(p)) d = p; } catch { /* 새 대화 */ }
  const a = d.avatars && typeof d.avatars === "object" ? d.avatars : {};
  return { avatars: { katia: String(a.katia || ""), dietrich: String(a.dietrich || "") } };
}

// 넓은 화면에서는 오른쪽 면 안이 스크롤되고, 좁은 화면(폰)에서는 페이지 전체가 스크롤된다.
const innerScroller = () => {
  const r = document.getElementById("right");
  if (!r) return null;
  const oy = getComputedStyle(r).overflowY;
  return (oy === "auto" || oy === "scroll") && r.scrollHeight > r.clientHeight + 2 ? r : null;
};
const nearBottom = () => {
  const sc = innerScroller();
  if (sc) return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160;
  const d = document.documentElement;
  return d.scrollHeight - window.scrollY - window.innerHeight < 160;
};
const toBottom = (smooth) => {
  const sc = innerScroller();
  const behavior = smooth ? "smooth" : "auto";
  if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior });
  else window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
};

export async function renderRoleplay(e, { password } = {}) {
  const id = e.id;
  let td = parseThread(e.data);
  let posts = [];
  let busy = false;
  let newCount = 0;
  let viaView = false; // 열람 비밀번호가 곧 오너 비밀번호인 대화를 그 비밀번호로 열었는지
  let ownerPw = false;
  try { const b = await ctx.q("rp:board"); board = { katia: b?.katia || "", dietrich: b?.dietrich || "" }; } catch { /* 기본 사진 없음 */ }

  const avatarOf = (p) => p.img || td.avatars[p.who] || board[p.who] || "";

  /* 머리말 */
  const settingsBtn = h("button", { type: "button", class: "btn ghost small", onclick: async () => {
    if (await ensurePw()) openSettings();
  } }, "대화 설정");
  const count = h("span", {});
  const head = h("div", { class: "rp-head" },
    ctx.backLink(),
    h("div", { class: "fileno" }, `FILE No. ${pad(e.no ?? e.id)} · ROLEPLAY`),
    h("div", { class: "rp-trow" }, h("h2", { class: "entry-title" }, e.title), settingsBtn),
    h("div", { class: "meta" }, e.entry_date ? h("span", {}, e.entry_date) : "",
      e.visibility ? h("span", { class: `stamp ${e.visibility}` }, VIS[e.visibility] || "") : "", count));
  const feed = h("div", { class: "rp-feed" }, h("div", { class: "skeleton" }, "LOADING…"));

  /* 글 불러오기 */
  async function fetchPosts(after = 0) {
    const out = [];
    let from = after;
    for (;;) {
      const r = await ctx.q("rp:posts", { id, after: from, password });
      if (r.ownerPw) ownerPw = true;
      out.push(...r.posts);
      if (r.done || !r.posts.length) break;
      from = r.posts[r.posts.length - 1].id;
    }
    return out;
  }
  const lastId = () => (posts.length ? posts[posts.length - 1].id : 0);
  const maxUpd = () => posts.reduce((m, p) => Math.max(m, p.updated_at || 0), 0);

  /* 그리기: 날짜는 위의 날짜 칸막이로 충분하니 줄마다 따로 적지 않는다. */
  function actions(p) {
    if (!writable()) return "";
    return h("span", { class: "rp-meta" },
      h("button", { type: "button", class: "rp-act", onclick: () => startEdit(p) }, "수정"),
      h("button", { type: "button", class: "rp-act", onclick: () => removePost(p) }, "삭제"));
  }
  function rowFor(p, prev) {
    if (p.who === "narr") {
      return h("div", { class: "rp-narr", "data-id": p.id }, h("p", {}, p.body), actions(p));
    }
    const right = p.who === "dietrich";
    const first = !prev || prev.who !== p.who || !!p.img;
    const pic = first ? photo(p.who, avatarOf(p)) : h("div", { class: "rp-spacer" });
    const col = h("div", { class: "rp-col" },
      first ? h("div", { class: "rp-name" }, WHO[p.who]) : "",
      h("div", { class: "rp-bubble" }, p.body), actions(p));
    return h("div", { class: "rp-row " + (right ? "right" : "left"), "data-id": p.id }, ...(right ? [col, pic] : [pic, col]));
  }
  function drawFeed() {
    feed.replaceChildren();
    count.textContent = `${posts.length}개의 글`;
    if (!posts.length) {
      feed.append(h("div", { class: "rp-empty" }, writable() ? "아직 글이 없어요. 아래에서 첫 줄을 적어 보세요." : "아직 글이 없어요."));
      return;
    }
    let prev = null, day = "";
    for (const p of posts) {
      const d = dayOf(p.created_at);
      if (d !== day) { feed.append(h("div", { class: "rp-day" }, d)); day = d; prev = null; }
      feed.append(rowFor(p, prev));
      prev = p;
    }
  }

  /* 쓴 글 고치기·지우기 */
  function startEdit(p) {
    const row = feed.querySelector(`[data-id="${p.id}"]`);
    if (!row) return;
    let who = p.who, img = p.img || "";
    const btns = KEYS.map((k) => h("button", { type: "button", class: "rp-w" + (k === who ? " on" : ""), onclick: () => { who = k; paint(); } }, WHO[k]));
    const paint = () => btns.forEach((b, i) => b.classList.toggle("on", KEYS[i] === who));
    const ta = h("textarea", { class: "rp-text", rows: "3", maxlength: String(MAX), "aria-label": "내용 수정" });
    ta.value = p.body;
    const chip = h("span", { class: "rp-imgchip" });
    const drawChip = () => {
      chip.replaceChildren();
      if (img) chip.append(photo(who === "narr" ? "katia" : who, img), h("button", { type: "button", class: "rp-act", onclick: () => { img = ""; drawChip(); } }, "사진 빼기"));
    };
    drawChip();
    const msg = h("span", { class: "rp-err", "aria-live": "polite" });
    const save = h("button", { type: "button", class: "btn small" }, "저장");
    save.addEventListener("click", async () => {
      const body = ta.value.trim();
      if (!body) { msg.textContent = "내용을 입력해 주세요."; return; }
      save.disabled = true; msg.textContent = "";
      try {
        const r = await authed((x) => ctx.m("rp:editPost", { id, postId: p.id, who, body, img, ...x }));
        if (!r) { save.disabled = false; return; }
        Object.assign(p, r.post); drawFeed();
      } catch (err) { msg.textContent = ctx.describeError(err); save.disabled = false; }
    });
    const form = h("div", { class: "rp-edit" },
      h("div", { class: "rp-who" }, btns), ta,
      h("div", { class: "rp-erow" },
        h("button", { type: "button", class: "btn ghost small", onclick: () => pickImage((u) => { img = u; drawChip(); }) }, "프로필사진 수정"), chip,
        h("span", { class: "rp-spc" }), msg, save,
        h("button", { type: "button", class: "btn ghost small", onclick: () => form.replaceWith(row) }, "취소")));
    row.replaceWith(form);
    ta.focus();
  }
  async function removePost(p) {
    if (!confirm("해당 대화를 삭제할까요?")) return;
    try {
      const r = await authed((x) => ctx.m("rp:removePost", { id, postId: p.id, ...x }));
      if (!r) return;
      posts = posts.filter((q) => q.id !== p.id); drawFeed(); refreshJump();
    } catch (err) { ctx.toast(ctx.describeError(err)); }
  }

  /* 쓰기칸 */
  let who = KEYS.includes(store.get("dk_rp_who")) ? store.get("dk_rp_who") : "katia";
  let img = "";
  const whoBtns = KEYS.map((k) => h("button", { type: "button", class: "rp-w" + (k === who ? " on" : ""), onclick: () => {
    who = k; store.set("dk_rp_who", k); whoBtns.forEach((b, i) => b.classList.toggle("on", KEYS[i] === who)); drawChip();
  } }, WHO[k]));
  const ta = h("textarea", { class: "rp-text", rows: "2", maxlength: String(MAX), placeholder: "내용을 입력하세요.", "aria-label": "내용" });
  const grow = () => { ta.style.height = "auto"; ta.style.height = `${Math.min(ta.scrollHeight, 170)}px`; };
  ta.addEventListener("input", grow);
  ta.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send(); } });
  const chip = h("span", { class: "rp-imgchip" });
  function drawChip() {
    chip.replaceChildren();
    if (img) chip.append(photo(who === "narr" ? "katia" : who, img), h("button", { type: "button", class: "rp-act", onclick: () => { img = ""; drawChip(); } }, "사진 빼기"));
  }
  const imgBtn = h("button", { type: "button", class: "btn ghost small", onclick: () => pickImage((u) => { img = u; drawChip(); }) }, "프로필사진 수정");
  const sendBtn = h("button", { type: "button", class: "btn", onclick: () => send() }, "등록");
  // 입력창 다시 닫기: 비밀번호로 연 경우엔 비밀번호를 잊고 Password 한 줄로, 오너 접속 중이면 "입력창 열기" 한 줄로 돌아간다.
  const lockBtn = h("button", { type: "button", class: "btn ghost small", onclick: () => {
    if (ctx.isOwner() || viaView) closed = true; else rpPw = "";
    drawTray(); drawFeed(); refreshJump();
  } }, "완료");
  async function send() {
    const body = ta.value.trim();
    if (!body) { ta.focus(); return; }
    if (busy) return;
    busy = true; sendBtn.disabled = true;
    try {
      const r = await authed((x) => ctx.m("rp:post", { id, who, body, img: who === "narr" ? "" : img, ...x }));
      if (r) {
        posts.push(r.post); drawFeed();
        ta.value = ""; grow(); img = ""; drawChip();
        newCount = 0; requestAnimationFrame(() => { toBottom(true); setTimeout(() => { refreshJump(); readNow(); }, 450); });
      }
    } catch (err) { ctx.toast(ctx.describeError(err)); } finally { busy = false; sendBtn.disabled = false; }
  }
  const composer = [
    h("div", { class: "rp-who" }, whoBtns), ta,
    h("div", { class: "rp-erow" }, imgBtn, chip, h("span", { class: "rp-spc" }),
      h("span", { class: "rp-hint" }, "Ctrl+Enter 로 등록"), lockBtn, sendBtn),
  ];

  /* 방문자에게는 아래에 Password 한 줄만 보인다. */
  const lockInput = h("input", { type: "password", autocomplete: "current-password", "aria-label": "Password" });
  const lockMsg = h("span", { class: "rp-lock-msg", "aria-live": "polite" });
  const lockStrip = h("form", { class: "rp-lock", onsubmit: async (ev) => {
    ev.preventDefault();
    const v = lockInput.value;
    if (!v) return;
    lockMsg.textContent = "…";
    try {
      const r = await ctx.m("rp:check", { password: v });
      if (r.ok) { rpPw = v; closed = false; lockInput.value = ""; lockMsg.textContent = ""; drawTray(); drawFeed(); refreshJump(); ta.focus(); }
      else { lockMsg.textContent = r.message || "맞지 않아요."; lockInput.select(); }
    } catch (err) { lockMsg.textContent = ctx.describeError(err); }
  } }, h("label", {}, "Password:"), lockInput, lockMsg);
  // 오너가 입력창을 닫아 둔 경우
  const reopenBar = h("div", { class: "rp-reopen" },
    h("button", { type: "button", class: "btn ghost small", onclick: () => { closed = false; drawTray(); drawFeed(); refreshJump(); } }, "입력창 열기"));

  const tray = h("div", { class: "rp-tray" });
  function drawTray() {
    settingsBtn.hidden = !writable();
    tray.replaceChildren(...(!canWrite() ? [lockStrip] : closed ? [reopenBar] : composer));
  }

  /* 최신 글로 이동 */
  const jump = h("button", { type: "button", class: "rp-jump", hidden: true, onclick: () => { newCount = 0; toBottom(true); } });
  function refreshJump() {
    const away = !nearBottom() && posts.length > 0;
    jump.hidden = !away;
    jump.classList.toggle("new", newCount > 0);
    jump.textContent = newCount > 0 ? `새 글 ${newCount}개 · 최신 글로 이동 ↓` : "최신 글로 이동 ↓";
    if (!away) { newCount = 0; readNow(); }
  }
  // 맨 아래까지 읽었으면 이 대화방의 새 글 표시를 끈다.
  function readNow() {
    const last = lastId();
    if (last && nearBottom() && markSeen(id, last)) ctx.refreshLeft();
  }

  const dock = h("div", { class: "rp-dock" }, jump, tray);
  drawTray();

  const root = h("div", { class: "rp-view" }, head, feed, dock);
  ctx.setRight("entry", root);

  /* 처음 불러오기: 맨 위가 보이게 둔다. */
  try {
    posts = await fetchPosts();
    // 따로 정한 열람 비밀번호가 없어서 방금 넣은 비밀번호가 오너 비밀번호이면, Password 칸 대신 "입력창 열기" 버튼을 보여 준다.
    if (ownerPw && password && !ctx.isOwner() && !rpPw) { rpPw = password; closed = true; }
    viaView = ownerPw && !!password;
    drawTray();
    drawFeed();
  } catch (err) {
    feed.replaceChildren(h("div", { class: "empty" }, ctx.describeError(err)));
    return;
  }
  refreshJump();

  /* 스크롤·새 글 확인 */
  let raf = 0;
  const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; refreshJump(); }); };
  addEventListener("scroll", onScroll, { passive: true, capture: true });
  async function poll() {
    if (!root.isConnected || document.hidden || busy) return;
    try {
      const s = await ctx.q("rp:stat", { id, password });
      if (s.last === lastId() && s.n === posts.length && s.upd <= maxUpd()) return;
      const before = lastId();
      const wasNear = nearBottom();
      posts = await fetchPosts();
      const added = posts.filter((p) => p.id > before).length;
      drawFeed();
      if (added) { if (wasNear) requestAnimationFrame(() => toBottom(true)); else newCount += added; }
      refreshJump();
    } catch { /* 다음 확인 때 다시 */ }
  }
  const timer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(timer); clearInterval(timer2);
      removeEventListener("scroll", onScroll, { capture: true });
      return;
    }
    poll();
  }, 20000);
  const timer2 = setInterval(() => { if (root.isConnected) refreshJump(); }, 4000);

  /* 대화 설정 */
  function openSettings() {
    const title = h("input", { type: "text", value: e.title, maxlength: 200, "aria-label": "대화 제목" });
    const vc = visControls(e.visibility || "owner", !!e.hasLock);
    const mine = { katia: td.avatars.katia, dietrich: td.avatars.dietrich };
    const base = { katia: board.katia, dietrich: board.dietrich };
    const msg = h("div", { class: "msg", "aria-live": "polite" });
    const save = h("button", { class: "btn", type: "submit" }, "저장");
    const del = h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!confirm("이 대화방과 안의 모든 글이 지워지고 되돌릴 수 없어요. 대화방을 삭제할까요?")) return;
      try {
        const r = await authed((x) => ctx.m("rp:removeThread", { id, ...x }));
        if (!r) return;
        dlg.close(); ctx.toast("삭제했습니다."); await ctx.changed(); ctx.go("#/s/roleplay");
      } catch (err) { msg.textContent = ctx.describeError(err); }
    } }, "대화방 삭제");
    const dlg = modal("대화 설정", [
      h("form", { onsubmit: async (ev) => {
        ev.preventDefault();
        if (!title.value.trim()) { msg.textContent = "제목을 입력해 주세요."; return; }
        save.disabled = true; msg.textContent = "저장 중…";
        try {
          const r = await authed((x) => ctx.m("rp:updateThread", { id, title: title.value, visibility: vc.vis(), lockPassword: vc.lock(), avatars: mine, ...x }));
          if (!r) { save.disabled = false; msg.textContent = ""; return; }
          if (base.katia !== board.katia || base.dietrich !== board.dietrich) {
            const b = await authed((x) => ctx.m("rp:saveBoard", { avatars: base, ...x }));
            if (b) board = { ...base };
          }
          dlg.close(); ctx.toast("저장했습니다."); await ctx.changed(); ctx.reload();
        } catch (err) { msg.textContent = ctx.describeError(err); save.disabled = false; }
      } },
      h("label", {}, "제목", title), ...vc.node,
      h("p", { class: "rp-sec" }, "이 대화의 프로필 사진"),
      h("div", { class: "help" }, "비워 두면 아래 기본 사진을 써요."),
      avatarRow("katia", () => mine.katia, (u) => { mine.katia = u; }, "기본 사진 쓰기"),
      avatarRow("dietrich", () => mine.dietrich, (u) => { mine.dietrich = u; }, "기본 사진 쓰기"),
      h("p", { class: "rp-sec" }, "기본 프로필 사진 (모든 대화)"),
      avatarRow("katia", () => base.katia, (u) => { base.katia = u; }, "사진 빼기"),
      avatarRow("dietrich", () => base.dietrich, (u) => { base.dietrich = u; }, "사진 빼기"),
      h("div", { class: "stack", style: "margin-top:1rem" }, save, del), msg),
    ]);
  }
}

/* ───────── 백업 ───────── */
export async function rpBackupFetch(onProgress) {
  const b = await ctx.q("rp:board");
  const posts = [];
  let after = 0;
  for (;;) {
    const part = await ctx.q("rp:exportPosts", { after });
    if (!part.length) break;
    posts.push(...part); onProgress?.(posts.length);
    after = part[part.length - 1].id;
  }
  return { board: b, posts };
}

export async function rpBackupRestore({ board: b, posts }, onProgress) {
  if (b && (b.katia || b.dietrich)) await ctx.m("rp:saveBoard", { avatars: { katia: b.katia || "", dietrich: b.dietrich || "" } });
  const enc = new TextEncoder();
  let chunk = [], size = 0, done = 0;
  const flush = async () => {
    if (!chunk.length) return;
    await ctx.m("rp:importPosts", { rows: chunk });
    done += chunk.length; onProgress?.(done);
    chunk = []; size = 0;
  };
  for (const p of posts || []) {
    const n = enc.encode(JSON.stringify(p)).length;
    if (chunk.length && (chunk.length >= 50 || size + n > 40000)) await flush();
    chunk.push(p); size += n;
  }
  await flush();
}

export function rpToMarkdown(entry, posts) {
  return (posts || []).filter((p) => p.entry_id === entry.id)
    .map((p) => (p.who === "narr" ? `*${p.body}*` : `**${WHO[p.who] || p.who}:** ${String(p.body).replace(/\n/g, "  \n")}`)).join("\n\n");
}
