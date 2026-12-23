import { createNaru } from "https://sdk.naru.pub/sdk/1.2.0/naru.js";
import { h, pad, imgUrl, setImageBase, getImageBase, renderMarkdown, parseFields, tagList } from "./util.js";
import { setMediaMap } from "./mediamap.js";
import { openMediaSave } from "./mediasave.js";
import { parseData, renderCharacter, buildCharacterEditView } from "./characters.js";
import { CHAT_DEFAULT, parseChat, renderChatView, buildChatEditor, chatToMarkdown } from "./chat.js";
import { galleryImages, stripBodyImages, renderGalleryPhotos, buildGalleryEditor, lockIcon } from "./gallery.js";
import { wmeta, writingRows, writingView, renderWritingEditor, htmlToText } from "./writings.js";
import { uploadMedia } from "./upload.js";
import { buildIntro } from "./intro.js";
import { initBgm } from "./bgm.js";
import { parseTrpg, renderTrpgViewer, trpgIndex, trpgToMarkdown } from "./trpg.js";
import { renderTrpgEditor } from "./trpgedit.js";
import { ckFilterBar, ckApply, ckListBody, renderCheckViewer, renderCheckEditor, ckToMarkdown } from "./checks.js";
import { worldKind, renderWorldViewer, renderWorldEditor, worldToMarkdown, buildWorldHub } from "./world.js";
import { initRoleplay, rpNewButton, rpStatsLoad, rpListBody, renderRoleplay, rpBackupFetch, rpBackupRestore, rpToMarkdown } from "./roleplay.js";

const naru = createNaru({ site: "mistynocturn" });

const SECTIONS = [
  { key: "world", label: "World", ko: "세계관", code: "01" },
  { key: "characters", label: "Characters", ko: "인물 프로필", code: "02" },
  { key: "archive", label: "Archive", ko: "썰 백업", code: "03" },
  { key: "roleplay", label: "Roleplay", ko: "역극", code: "04" },
  { key: "gallery", label: "Gallery", ko: "이미지 갤러리", code: "05" },
  { key: "writings", label: "Writings", ko: "글 서재", code: "06" },
  { key: "checklist", label: "Pair/Check", ko: "페어틀 & 체크리스트", code: "07" },
  { key: "twitter", label: "Twitter", ko: "월별 타임라인", code: "08" },
  { key: "trpg", label: "TRPG", ko: "세션 로그", code: "09" },
];
const SEC = Object.fromEntries(SECTIONS.map((s) => [s.key, s]));
const VIS = {
  public: { label: "PUBLIC", ko: "전체 공개" },
  locked: { label: "LOCKED", ko: "비밀번호 공개" },
  owner: { label: "SECRET", ko: "오너 전용" },
};
const STAT_KEYS = ["근력", "민첩", "정신", "건강", "외모", "교육", "체구", "지능"];

// 순서가 고정인 게시판: #001이 맨 위, 정렬 토글 없음
const FIXED_ORDER = new Set(["characters", "world"]);

// 게시판별 기본 카테고리 (오너가 "카테고리 편집"에서 바꾸면 설정이 우선한다)
const DEFAULT_CATS = {
  archive: ["DM", "IF", "AU", "ETC"],
  writings: ["SHORT", "SERIES", "SETTING", "ETC"],
  checklist: ["Pair template", "Checklist"],
  gallery: ["NOCTEA", "BINI", "PICREW & NEKA", "COMMISSION", "GIVEN", "ETC"],
};

const store = {
  get(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
  set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* 저장 불가 환경 */ } },
  sget(k) { try { return sessionStorage.getItem(k) || ""; } catch { return ""; } },
  sset(k, v) { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch { /* */ } },
};

const state = {
  token: store.get("dk_token"),
  owner: false,
  hasPassword: true,
  counts: {},
  lists: {},
  pw: {},
  opened: false,
  site: { home: null, bgm: null, categories: null, worldhub: null, mediamap: null },
  cat: {},
};
let bgm = null;

const $ = (id) => document.getElementById(id);

// 나루는 JSON이 아닌 값(undefined)이 들어 있으면 요청을 거절하므로, 값이 없는 칸은 빼고 보낸다.
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const q = (name, args = {}) => naru.query(name, defined({ token: state.token, ...args }));
const m = (name, args = {}) => naru.mutate(name, defined({ token: state.token, ...args }));

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// 요청이 몰려 잠시 막히면 쉬었다가 다시 시도한다.
async function withRetry(fn, onWait) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (err) {
      if (err?.code === "RATE_LIMITED" && attempt < 6) { onWait?.(); await sleep(15000); continue; }
      throw err;
    }
  }
}

/* ───────── 큰 문서 나눠 올리기 ─────────
   나루는 저장 요청 하나를 약 64KB까지만 받는다. 대화가 길어 그보다 커지면
   조각으로 나눠 먼저 올려 두고, 저장할 때 서버가 합친다. */
const enc = new TextEncoder();
const byteLen = (s) => enc.encode(String(s ?? "")).length;
const BIG = 12000; // 바이트. 데이터·본문 각각 이 크기를 넘으면 나눠 올린다.

function splitBytes(text, max = 40000) {
  const parts = [];
  let cur = "", n = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    const b = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (n + b > max) { parts.push(cur); cur = ""; n = 0; }
    cur += ch; n += b;
  }
  if (cur) parts.push(cur);
  return parts;
}

async function stageText(text, onWait) {
  const parts = splitBytes(String(text));
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  for (let i = 0; i < parts.length; i++) {
    await withRetry(() => m("archive:stage", { upload: id, idx: i, part: parts[i] }), onWait);
  }
  return { id, parts: parts.length };
}

// 큰 data·body가 있으면 조각으로 올리고, 저장 요청에는 조각 번호만 담는다.
async function prepareBig(row, onNote) {
  const out = { ...row };
  const note = () => onNote?.("큰 문서라 나눠서 올리는 중… 잠시만 기다려 주세요.");
  if (byteLen(out.data) > BIG) { note(); out.dataUpload = await stageText(out.data, note); delete out.data; }
  if (byteLen(out.body) > BIG) { note(); out.bodyUpload = await stageText(out.body, note); delete out.body; }
  return out;
}

// action = ["되돌리기", 함수] 를 주면 알림 옆에 버튼이 붙는다.
function toast(text, action) {
  const t = h("div", { class: "toast", role: "status" }, text);
  if (action) t.append(h("button", { type: "button", onclick: () => { t.remove(); action[1](); } }, action[0]));
  document.body.append(t);
  setTimeout(() => t.remove(), action ? 7000 : 3600);
}

/* ───────── 카테고리·정렬 ───────── */
const catsOf = (section) => {
  const c = state.site.categories?.[section];
  return Array.isArray(c) ? c : (DEFAULT_CATS[section] || null);
};
const hasAll = () => true;
// "" 은 ALL
function activeCat(section) {
  const cs = catsOf(section) || [];
  const v = state.cat[section];
  if (v === undefined) {
    // Gallery 는 새로고침하거나 주소로 바로 들어와도 보던 카테고리를 기억한다.
    if (section === "gallery") { const sv = store.sget("dk_cat_gallery"); if (sv && cs.includes(sv)) return sv; }
    return hasAll(section) ? "" : (cs[0] || "");
  }
  return v;
}
const sortMode = () => (store.get("dk_sort") === "old" ? "old" : "new");
// 서버는 최신순(인물은 우선순위순)으로 준다. 고정 게시판은 #001이 위, 나머지는 작성순이면 뒤집는다.
function ordered(section, list) {
  if (section === "world") return [...list].sort((a, b) => a.no - b.no);
  if (FIXED_ORDER.has(section) || sortMode() === "new") return list;
  return [...list].reverse();
}
const inCat = (section, list) => {
  const c = catsOf(section) ? activeCat(section) : "";
  return c ? list.filter((e) => e.category === c) : list;
};

function sortBar(onChange) {
  const cur = sortMode();
  const mk = (k, label) => h("button", { type: "button", class: cur === k ? "on" : "",
    onclick: () => { store.set("dk_sort", k === "old" ? "old" : ""); onChange(); } }, label);
  return h("div", { class: "sortbar" }, h("span", {}, "정렬 기준"),
    h("span", { class: "sort" }, mk("new", "최신순"), h("i", {}, "/"), mk("old", "작성순")));
}

function catTabs(section, list, onPick) {
  const cs = catsOf(section);
  const cur = activeCat(section);
  const count = (c) => (c ? list.filter((e) => e.category === c).length : list.length);
  const tab = (value, label) => h("button", { type: "button", class: "cat" + (cur === value ? " on" : ""), onclick: () => onPick(value) },
    label, h("sup", {}, String(count(value))));
  const box = h("div", { class: "cats", role: "tablist" },
    ...(hasAll(section) ? [tab("", "ALL")] : []), ...cs.map((c) => tab(c, c)));
  if (state.owner) {
    box.append(h("button", { type: "button", class: "cat", style: "font-weight:500;opacity:.55",
      onclick: () => openCategoryDialog(section) }, "카테고리 편집"));
  }
  return box;
}

/* ───────── 라우터 ───────── */
function parseRoute() {
  const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (!p.length) return { view: "home" };
  if (p[0] === "s" && SEC[p[1]]) {
    return p[2] ? { view: "entry", section: p[1], id: Number(p[2]) } : { view: "section", section: p[1] };
  }
  if (p[0] === "edit" && Number.isInteger(Number(p[1]))) return { view: "edit", id: Number(p[1]) };
  if (p[0] === "new") return { view: "edit", id: null, section: SEC[p[1]] ? p[1] : "archive" };
  return { view: "home" };
}

const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

/* ───────── 데이터 ───────── */
function describeError(e) {
  if (e?.code === "AUTH_REQUIRED") {
    state.token = ""; state.owner = false; store.set("dk_token", "");
    return "오너 로그인이 만료되었습니다. 다시 접속해 주세요.";
  }
  return e?.message || "알 수 없는 오류가 발생했습니다.";
}

async function refreshStatus() {
  try {
    const s = await q("archive:status");
    state.hasPassword = s.hasPassword;
    state.owner = s.owner;
    setImageBase(s.imageBase);
    if (!s.owner && state.token) { state.token = ""; store.set("dk_token", ""); }
  } catch { /* 목록 쪽에서 오류를 보여 준다 */ }
}

async function refreshCounts() {
  try { state.counts = await q("archive:counts"); } catch { /* */ }
}

// 대문·BGM 재생목록·카테고리 설정 (누구나 읽는다)
async function refreshSite() {
  try {
    const s = await q("site:settings");
    state.site = { home: s.home || null, bgm: s.bgm || null, categories: s.categories || null, worldhub: s.worldhub || null, mediamap: s.mediamap || null };
    setMediaMap(state.site.mediamap);
  } catch { /* 기본값을 쓴다 */ }
}

// 대문·BGM·카테고리 설정 저장 (오너만). 저장한 값은 곧바로 화면 상태에도 반영한다.
async function saveSite(key, value) {
  await m("site:saveSetting", { key, value });
  state.site[key] = JSON.parse(value);
  if (key === "mediamap") setMediaMap(state.site.mediamap);
}

async function loadList(section) {
  if (!state.lists[section]) state.lists[section] = await q("archive:list", { section });
  return state.lists[section];
}

const invalidate = () => { state.lists = {}; };

/* ───────── 화면: 틀 ───────── */
function renderTopbar() {
  const box = $("owner-tools");
  box.replaceChildren();
  const r = parseRoute();
  if (state.owner) {
    box.append(
      h("span", { class: "badge" }, "OWNER"),
      h("a", { class: "tool", href: `#/new/${r.section || "archive"}` }, "+ 새 문서"),
      h("button", { class: "tool", type: "button", onclick: openBackupDialog }, "백업"),
      h("button", { class: "tool", type: "button", onclick: openSettingsDialog }, "설정"),
      h("button", { class: "tool", type: "button", onclick: openPasswordDialog }, "비밀번호"),
      h("button", { class: "tool", type: "button", onclick: logout,
        title: "오너 모드를 끝내고, 링크로 들어온 방문자와 같은 화면으로 봅니다." }, "방문자 화면으로 보기"),
    );
  } else {
    box.append(h("button", { class: "tool on", type: "button", onclick: openLoginDialog },
      state.hasPassword ? "오너 권한으로 접속하기" : "처음 비밀번호 설정"));
  }
}

function renderTabs(active) {
  $("tabs").replaceChildren(...SECTIONS.map((s) =>
    h("a", { class: "tab" + (s.key === active ? " active" : ""), href: `#/s/${s.key}` },
      s.label, h("i", {}, state.counts[s.key] ? String(state.counts[s.key]) : ""))));
}

/* ───────── 화면: 왼쪽 ───────── */
// 공개 범위 스탬프: 전체 공개·비밀번호 공개·오너 전용 모두 표시한다.
const markFor = (vis) => (VIS[vis] ? h("span", { class: `mark ${vis}`, title: VIS[vis].ko }, VIS[vis].label) : "");

function renderToc() {
  $("left").replaceChildren(
    h("p", { class: "kicker" }, "INDEX"),
    h("h1", {}, "FILE CONTENTS"),
    h("p", { class: "sub" }, "열람 가능한 문서의 목차입니다."),
    h("ul", { class: "rows toc" }, SECTIONS.map((s) =>
      h("li", {}, h("a", { class: "row", href: `#/s/${s.key}` },
        h("span", { class: "no" }, s.code),
        h("span", { class: "ttl" }, s.label, h("small", {}, s.ko)),
        h("span", { class: "date" }, state.counts[s.key] ? `${state.counts[s.key]} files` : "—"))))),
  );
}

// Gallery 왼쪽: 카테고리 고르기
function galleryCatRows(list) {
  const cs = catsOf("gallery") || [];
  const cur = activeCat("gallery");
  const count = (c) => (c ? list.filter((e) => e.category === c).length : list.length);
  const pick = (value) => {
    state.cat.gallery = value;
    store.sset("dk_cat_gallery", value);
    if (parseRoute().view === "entry") go("#/s/gallery"); else { renderList("gallery"); renderGalleryGrid(); }
  };
  const rowFor = (value, label, idx) => h("li", {}, h("button", { type: "button", class: "row" + (cur === value ? " active" : ""), onclick: () => pick(value) },
    h("span", { class: "no" }, idx),
    h("span", { class: "ttl" }, label),
    h("span", { class: "date" }, String(count(value)))));
  const rows = [...(hasAll("gallery") ? [rowFor("", "ALL", "—")] : []), ...cs.map((c, i) => rowFor(c, c, pad(i + 1, 2)))];
  const box = h("div", {}, h("ul", { class: "rows catrows" }, rows));
  if (state.owner) {
    box.append(h("button", { type: "button", class: "btn ghost small", style: "margin-top:1rem", onclick: () => openCategoryDialog("gallery") }, "카테고리 편집"));
  }
  return box;
}

async function renderList(section, activeId) {
  const left = $("left");
  const sec = SEC[section];
  const cs = catsOf(section);
  const head = (...more) => left.replaceChildren(
    h("p", { class: "kicker" }, `SECTION ${sec.code}`),
    h("h1", {}, sec.label),
    ...(cs ? [] : [h("p", { class: "sub" }, sec.ko)]),
    ...more);
  if (!state.lists[section]) head(h("div", { class: "skeleton" }, "LOADING…"));
  let list;
  try {
    list = await loadList(section);
  } catch (e) {
    head(h("div", { class: "empty" }, `목록을 불러오지 못했습니다. ${describeError(e)}`));
    return;
  }
  const rpStats = section === "roleplay" ? await rpStatsLoad() : null;
  const now = parseRoute();
  if (now.section !== section && now.view !== "edit") return;

  if (section === "gallery") { head(galleryCatRows(list)); return; }

  const bits = [];
  if (section === "roleplay") bits.push(rpNewButton());
  if (cs) bits.push(catTabs(section, list, (c) => { state.cat[section] = c; renderList(section, parseRoute().id); }));
  if (section === "checklist") {
    // 필터 단추와 정렬을 한 줄에 둔다.
    bits.push(ckFilterBar(() => renderList(section, parseRoute().id), sortBar(() => renderList(section, parseRoute().id))));
  } else if (!FIXED_ORDER.has(section)) {
    bits.push(sortBar(() => renderList(section, parseRoute().id)));
  }

  let shown = ordered(section, inCat(section, list));
  if (section === "checklist") shown = ckApply(shown);
  let body;
  if (!list.length) {
    body = section === "roleplay"
      ? h("div", { class: "empty" }, ["아직 대화가 없어요.", h("br"), "위의 “+ 새 대화”로 시작해 보세요."])
      : h("div", { class: "empty" },
        state.owner
          ? ["이 분류에는 아직 문서가 없거나, 모두 오너 전용입니다.", h("br"), "위의 “+ 새 문서”로 만들어 보세요."]
          : ["공개된 기록이 아직 없습니다.", h("br"), "오너 비밀번호를 아는 분은 위쪽 “오너 권한으로 접속하기”를 눌러 주세요."]);
  } else if (!shown.length) {
    body = h("div", { class: "empty" }, "이 카테고리에는 아직 열람할 수 있는 문서가 없습니다.");
  } else if (section === "trpg") {
    body = trpgIndex(shown, { activeId, markFor, rerender: () => renderList(section, parseRoute().id) });
  } else if (section === "roleplay") {
    body = rpListBody(shown, { activeId, markFor, stats: rpStats });
  } else if (section === "writings") {
    // 시리즈는 이름 한 줄로 묶이고, 누르면 아래로 회차 목록이 펼쳐진다.
    body = writingRows(shown, { activeId, markFor, rerender: () => renderList(section, parseRoute().id) });
  } else if (section === "checklist") {
    body = ckListBody(shown, { activeId, markFor });
  } else {
    body = h("ul", { class: "rows" }, shown.map((e) =>
      h("li", {}, h("a", { class: "row" + (e.id === activeId ? " active" : ""), href: `#/s/${section}/${e.id}` },
        h("span", { class: "no" }, `#${pad(e.no, 3)}`),
        h("span", { class: "ttl" }, e.title, markFor(e.visibility),
          e.summary ? h("small", {}, e.summary) : ""),
        h("span", { class: "date" }, e.entry_date || "")))));
  }
  head(...bits, body);
}

/* ───────── 화면: 오른쪽 ───────── */
function setRight(kind, ...nodes) {
  const right = $("right");
  right.className = `page page-right is-${kind}`;
  right.replaceChildren(...nodes);
  right.scrollTop = 0;
  $("spread").classList.toggle("reading", kind === "entry" || kind === "trpg" || kind === "trpgedit");
  $("spread").classList.toggle("trpg-read", kind === "trpg" || kind === "trpgedit");
  $("spread").classList.toggle("intro", kind === "intro");
}

// 분류를 골랐지만 문서는 아직 안 고른 빈 화면
function renderWelcome(section) {
  setRight("welcome", h("div", { class: "welcome" },
    h("span", { class: "stamp" }, "CONFIDENTIAL"),
    h("p", { class: "big" }, "DKADE"),
    h("p", {}, "Dietrich Schwartz × Katia Feltroof"),
    h("p", {}, section ? "왼쪽 목록에서 문서를 골라 펼쳐 보세요." : "위쪽 탭이나 왼쪽 목차에서 열람할 분류를 골라 주세요."),
    h("div", { class: "legend" },
      ...Object.entries(VIS).map(([k, v]) => h("div", {}, h("span", { class: `stamp ${k}` }, v.label), v.ko)))));
}

// World 오른쪽: 메인 페이지 (대문 사진 · 한 줄 소개 · 문서 4개 케이스)
async function renderWorldHub() {
  setRight("entry", h("div", { class: "skeleton" }, "LOADING…"));
  let docs = [];
  try { docs = ordered("world", await loadList("world")); } catch (e) {
    setRight("entry", h("div", { class: "empty" }, `목록을 불러오지 못했습니다. ${describeError(e)}`)); return;
  }
  const r = parseRoute();
  if (r.view !== "section" || r.section !== "world") return;
  setRight("entry", buildWorldHub({
    docs, hub: state.site.worldhub, owner: state.owner, markFor,
    save: (value) => saveSite("worldhub", value),
    upload: (file) => uploadMedia(naru, file), toast,
  }));
}

// Gallery 오른쪽: 폴라로이드 모음. 비밀번호 글은 방문자에게 사진 대신 자물쇠만 보인다.
async function renderGalleryGrid() {
  setRight("gallery", h("div", { class: "skeleton" }, "LOADING…"));
  let list;
  try { list = await loadList("gallery"); } catch (e) {
    setRight("gallery", h("div", { class: "empty" }, `목록을 불러오지 못했습니다. ${describeError(e)}`)); return;
  }
  if (parseRoute().view !== "section" || parseRoute().section !== "gallery") return;
  const shown = ordered("gallery", inCat("gallery", list));
  const cur = activeCat("gallery");
  const grid = shown.length
    ? h("div", { class: "gal-grid" }, shown.map((e) => {
      const hidden = false;
      const src = hidden ? "" : imgUrl(e.cover);
      const thumb = hidden
        ? h("div", { class: "img lock" }, lockIcon(), h("span", { class: "lock-cap" }, "LOCKED"))
        : h("div", { class: "img", style: src ? `background-image:url('${src.replace(/'/g, "%27")}')` : "" },
          src ? "" : "NO PHOTO",
          e.visibility === "locked" ? h("span", { class: "lock-badge", title: "비밀번호 공개" }, lockIcon()) : "");
      return h("a", { class: "pol", href: `#/s/gallery/${e.id}` },
        thumb,
        h("b", {}, e.title, markFor(e.visibility)),
        h("small", {}, `#${pad(e.no, 3)}${e.entry_date ? ` · ${e.entry_date}` : ""}`));
    }))
    : h("div", { class: "empty" }, list.length ? "이 카테고리에는 아직 열람할 수 있는 사진이 없습니다." : "공개된 사진이 아직 없습니다.");
  setRight("gallery",
    h("div", { class: "gal-top" },
      h("div", { class: "fileno" }, `GALLERY · ${cur || "ALL"}`),
      sortBar(() => renderGalleryGrid())),
    grid);
}

// 맨 처음 화면
function renderIntro() {
  setRight("intro", buildIntro({
    loadList,
    home: state.site.home,
    owner: state.owner,
    save: (value) => saveSite("home", value),
    upload: (file) => uploadMedia(naru, file),
    toast,
  }));
}

function renderFields(entry) {
  const fields = parseFields(entry.fields);
  if (!fields.length) return null;
  const map = Object.fromEntries(fields);
  const hasStats = STAT_KEYS.every((k) => /^\d+$/.test(map[k] || ""));
  const info = fields.filter(([k]) => !(hasStats && STAT_KEYS.includes(k)));
  const frag = document.createDocumentFragment();
  if (info.length) {
    frag.append(h("section", { class: "sheet" }, h("h3", {}, "PROFILE"),
      h("dl", {}, info.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))));
  }
  if (hasStats) {
    frag.append(h("section", { class: "sheet" }, h("h3", {}, "STATUS"),
      h("div", { class: "stats" }, STAT_KEYS.map((k) => {
        const v = Math.max(0, Math.min(100, Number(map[k])));
        return h("div", { class: "stat" }, h("span", {}, k),
          h("div", { class: "bar" }, h("i", { style: `width:${v}%` })), h("em", {}, String(v)));
      }))));
  }
  return frag;
}

// 왼쪽 목록은 계속 떠 있으므로, 이 버튼은 문서를 닫고 빈 화면으로 돌아간다.
const backLink = (section) => h("a", { class: "btn ghost back", href: `#/s/${section}` },
  section === "gallery" ? "목록으로 돌아가기" : "닫기");

function entryHeader(e) {
  return [
    backLink(e.section),
    h("div", { class: "fileno" }, `FILE No. ${pad(e.no ?? e.id)} · ${SEC[e.section]?.label.toUpperCase() || ""}`),
    h("h2", { class: "entry-title" }, e.title),
    h("div", { class: "meta" },
      e.entry_date ? h("span", {}, e.entry_date) : "",
      e.category ? h("span", {}, e.category) : "",
      e.visibility ? h("span", { class: `stamp ${e.visibility}` }, VIS[e.visibility]?.label || "") : ""),
  ];
}

// 사진 모음 보기: 위에 제목·날짜·공개범위·수정·태그, 아래에 사진이 한 장씩 쌓인다. 이전·다음 글로 오갈 수 있다.
async function renderGalleryViewer(e, ownerActions) {
  let all = [];
  try { all = await loadList("gallery"); } catch { /* 목록 없이도 사진은 보여 준다 */ }
  let seq = ordered("gallery", inCat("gallery", all));
  if (!seq.some((x) => x.id === e.id)) seq = ordered("gallery", all);
  const idx = seq.findIndex((x) => x.id === e.id);
  const prev = idx > 0 ? seq[idx - 1] : null;
  const next = idx >= 0 && idx < seq.length - 1 ? seq[idx + 1] : null;
  const nav = (item, label, dir) => item
    ? h("a", { class: "btn ghost", href: `#/s/gallery/${item.id}`, "aria-label": `${dir} 사진` }, label)
    : h("button", { class: "btn ghost", type: "button", disabled: true }, label);
  const tags = tagList(e.tags);
  const [, ...head] = entryHeader(e);
  const photos = renderGalleryPhotos(galleryImages(e), e.title);
  // 같은 이동 줄을 위와 아래에 둔다. (사진을 다 보고 맨 아래에서 바로 나가거나 다음 사진으로 갈 수 있게)
  const navBar = (extra = {}) => h("div", { class: "viewer-nav", ...extra },
    h("a", { class: "btn ghost back", href: "#/s/gallery" }, "목록으로 돌아가기"),
    nav(prev, "← 이전 글", "이전"), nav(next, "다음 글 →", "다음"),
    idx >= 0 ? h("span", { class: "count" }, `${idx + 1} / ${seq.length}`) : "");
  setRight("entry",
    navBar(),
    ...head, ownerActions,
    tags.length ? h("div", { class: "tags" }, tags.map((t) => h("span", {}, `#${t}`))) : "",
    photos,
    navBar({ style: "margin-top:1.6rem" }));
  const onKey = (ev) => {
    if (!photos.isConnected) { document.removeEventListener("keydown", onKey); return; }
    if (/^(input|textarea|select)$/i.test(ev.target.tagName) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const to = ev.key === "ArrowLeft" ? prev : ev.key === "ArrowRight" ? next : null;
    if (to) location.hash = `#/s/gallery/${to.id}`;
  };
  document.addEventListener("keydown", onKey);
}

// 글 서재 보기: 이전·다음(시리즈는 이전화·다음화), 시리즈 표시, 본문(삽화 포함), 원문 단추
async function renderWritingViewer(e) {
  let all = [];
  try { all = await loadList("writings"); } catch { /* 목록 없이도 글은 보여 준다 */ }
  const v = writingView(e, all);
  const [, fileno, title, meta] = entryHeader(e);
  const tags = tagList(e.tags);
  const acts = state.owner || v.top
    ? h("div", { class: "owner-actions" }, state.owner ? h("a", { class: "btn", href: `#/edit/${e.id}` }, "수정") : "", v.top)
    : "";
  v.navBottom.classList.add("w-nav-bottom");
  setRight("entry", v.nav, fileno, v.tag, title, meta, acts,
    tags.length ? h("div", { class: "tags" }, tags.map((t) => h("span", {}, `#${t}`))) : "",
    v.body, v.source, v.navBottom);
}

async function renderEntry(section, id) {
  setRight("entry", h("div", { class: "skeleton" }, "OPENING FILE…"));
  let e;
  try {
    e = await q("archive:get", { id, password: state.pw[id] || undefined });
  } catch (err) {
    if (err.code === "ACCESS_DENIED") delete state.pw[id];
    setRight("entry", backLink(section), h("div", { class: "empty" }, describeError(err)));
    return;
  }
  if (parseRoute().id !== id) return;

  if (e.locked) {
    const input = h("input", { type: "password", placeholder: "열람 비밀번호", autocomplete: "off", "aria-label": "열람 비밀번호",
      style: "padding:.55rem .7rem;background:#fbfaf6;font-size:1rem;min-width:200px" });
    const msg = h("div", { class: "msg", "aria-live": "polite" });
    const form = h("form", { class: "field-row", onsubmit: async (ev) => {
      ev.preventDefault();
      if (!input.value) return;
      state.pw[id] = input.value;
      msg.textContent = "확인 중…";
      try {
        await q("archive:get", { id, password: input.value });
        await renderEntry(section, id);
      } catch (err) {
        delete state.pw[id];
        msg.textContent = describeError(err);
        input.select();
      }
    } }, input, h("button", { class: "btn", type: "submit" }, "열람"));
    setRight("entry", ...entryHeader(e),
      h("div", { class: "gate" }, h("span", { class: "stamp locked" }, "LOCKED"),
        h("p", {}, "비밀번호가 걸린 문서입니다."), form, msg));
    return;
  }

  const ownerActions = state.owner ? h("div", { class: "owner-actions" },
    h("a", { class: "btn", href: `#/edit/${e.id}` }, "수정")) : "";

  if (e.section === "roleplay") {
    await renderRoleplay(e, { password: state.pw[id] || undefined });
    return;
  }

  if (e.section === "gallery") {
    await renderGalleryViewer(e, ownerActions);
    return;
  }

  if (e.section === "trpg") {
    const td = parseTrpg(e);
    if (td) setRight("trpg", renderTrpgViewer(e, td, { owner: state.owner }));
    else setRight("entry", ...entryHeader(e), ownerActions, h("div", { class: "empty" }, "세션 로그 데이터가 아직 없습니다."));
    return;
  }

  if (e.section === "writings") {
    await renderWritingViewer(e);
    return;
  }

  if (e.section === "checklist") {
    renderCheckViewer(e, { ownerActions, header: entryHeader, setRight });
    return;
  }

  if (e.section === "world" && worldKind(e)) {
    let docs = [];
    try { docs = await loadList("world"); } catch { /* 이웃 문서 링크 없이 표시 */ }
    renderWorldViewer(e, { ownerActions, header: entryHeader, setRight, docs });
    return;
  }

  const data = e.section === "characters" ? parseData(e) : null;
  if (data) {
    setRight("entry", ...entryHeader(e), ownerActions, renderCharacter(e, data));
    return;
  }

  // Archive 대화 기록
  const chat = e.section === "archive" ? parseChat(e) : null;
  if (chat) {
    setRight("entry", ...entryHeader(e), ownerActions, renderChatView(chat));
    return;
  }

  const tags = tagList(e.tags);
  const cover = imgUrl(e.cover);
  setRight("entry",
    ...entryHeader(e),
    ownerActions,
    cover ? h("img", { class: "cover-img", src: cover, alt: e.title }) : "",
    renderFields(e),
    tags.length ? h("div", { class: "tags" }, tags.map((t) => h("span", {}, `#${t}`))) : "",
    e.body ? renderMarkdown(e.body) : h("div", { class: "empty" }, "아직 본문이 없습니다."),
  );
}

/* ───────── 편집기 ───────── */
function visibilityControls(e) {
  let vis = e.visibility || "owner";
  const lock = h("input", { type: "password", autocomplete: "new-password", placeholder: e.hasLock ? "비워 두면 기존 비밀번호 유지" : "4자 이상" });
  const lockLabel = h("label", {}, "열람 비밀번호", lock,
    h("div", { class: "help" }, "이 문서를 열려는 사람이 입력하는 비밀번호입니다. 오너 비밀번호와 달라도 됩니다."));
  lockLabel.hidden = vis !== "locked";
  const radios = h("div", { class: "radios" }, Object.entries(VIS).map(([k, v]) =>
    h("label", {}, h("input", { type: "radio", name: "vis", value: k, checked: k === vis,
      onchange: () => { vis = k; lockLabel.hidden = vis !== "locked"; } }), `${v.ko} (${v.label})`)));
  return {
    node: [h("label", {}, "공개 범위", radios), lockLabel],
    vis: () => vis,
    lock: () => lock.value || undefined,
  };
}

async function runSave(btn, msg, payload, section, after) {
  btn.disabled = true; msg.textContent = "저장 중…";
  try {
    const body = await prepareBig(payload, (t) => { msg.textContent = t; });
    msg.textContent = "저장 중…";
    const res = await withRetry(() => m("archive:save", body), () => { msg.textContent = "잠시 쉬는 중이에요. 곧 이어서 저장합니다…"; });
    after?.();
    invalidate(); await refreshCounts();
    toast("저장했습니다.");
    go(`#/s/${section}/${res.id}`);
  } catch (err) {
    msg.textContent = describeError(err);
    btn.disabled = false;
    if (!state.owner) renderTopbar();
  }
}

function removeButton(e, id, msg, after) {
  return id == null ? "" : h("button", { class: "btn danger", type: "button", onclick: async () => {
    if (!confirm(`“${e.title}” 문서를 삭제할까요? 되돌릴 수 없습니다.\n(삭제 전에 백업을 받아 두면 안전합니다.)`)) return;
    try {
      await m("archive:remove", { id });
      after?.();
      invalidate(); await refreshCounts(); toast("삭제했습니다."); go(`#/s/${e.section}`);
    } catch (err) { msg.textContent = describeError(err); }
  } }, "삭제");
}

// 컴퓨터에서 파일을 골라 올리는 작은 버튼 (일반 문서 편집용)
function uploadButton(label, accept, onUrl) {
  const input = h("input", { type: "file", accept, multiple: true, hidden: true });
  const btn = h("button", { type: "button", class: "btn ghost small", onclick: () => input.click() }, label);
  input.addEventListener("change", async () => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    btn.disabled = true;
    try {
      for (let i = 0; i < files.length; i++) {
        btn.textContent = `올리는 중… ${i + 1}/${files.length}`;
        const r = await uploadMedia(naru, files[i]);
        onUrl(r.url, files[i]);
      }
    } catch (err) { toast(err.message || "업로드에 실패했습니다."); } finally { btn.disabled = false; btn.textContent = label; }
  });
  return h("span", {}, btn, input);
}

// 인물 수정 화면: 보기 화면 위에서 바로 고친다. 임시 저장, 저장 여부 표시, 동시 수정 경고를 갖춘다.
function renderCharacterEditor(e, r, vc, msg, sortInput, cancelHref) {
  const draftKey = r.id != null ? `dk_draft_${r.id}` : "dk_draft_new";
  const readDraft = () => { try { return JSON.parse(store.get(draftKey)); } catch { return null; } };
  const deps = {
    upload: (file, onProgress) => uploadMedia(naru, file, onProgress),
    toast,
    undo: (text, fn) => toast(text, ["되돌리기", fn]),
  };

  const nameInput = h("input", { type: "text", class: "ie ie-title", maxlength: 200, placeholder: "이름", "aria-label": "이름",
    oninput: (ev) => { e.title = ev.target.value; } });
  const summaryInput = h("input", { type: "text", class: "ie", maxlength: 200, "aria-label": "목록에 보일 한 줄 설명",
    placeholder: "목록에 보일 한 줄 설명 (예: 특수군 출신 경찰관 · 강화인간)" });
  const holder = h("div");
  let view;
  const mount = (data, title, summary) => {
    e.title = title;
    nameInput.value = title;
    summaryInput.value = summary;
    view = buildCharacterEditView(e, data, deps);
    holder.replaceChildren(view.node);
  };
  const snap = () => JSON.stringify([e.title || "", summaryInput.value, view.collect()]);

  mount(parseData(e), e.title || "", e.summary || "");
  const saved = snap();

  const stateEl = h("span", { class: "state" }, "저장된 상태");
  const refresh = () => {
    const dirty = snap() !== saved;
    stateEl.textContent = dirty ? "● 저장 안 됨" : "저장된 상태";
    stateEl.classList.toggle("dirty", dirty);
    return dirty;
  };
  const writeDraft = () => {
    if (refresh()) store.set(draftKey, JSON.stringify({ title: e.title || "", summary: summaryInput.value, data: view.collect(), base: e.updated_at || "", at: Date.now() }));
  };
  const flush = () => { if (holder.isConnected) writeDraft(); };
  const timer = setInterval(() => { if (!holder.isConnected) { clearInterval(timer); return; } writeDraft(); }, 2500);
  holder.addEventListener("input", () => refresh());
  window.addEventListener("hashchange", writeDraft, { once: true });
  window.addEventListener("beforeunload", flush);
  const clearDraft = () => { store.set(draftKey, ""); clearInterval(timer); window.removeEventListener("hashchange", writeDraft); };

  // 저장하지 않은 임시 글이 남아 있으면 이어 쓸지 묻는다.
  const banner = h("div");
  const draft = readDraft();
  if (draft?.data && JSON.stringify([draft.title, draft.summary, draft.data]) !== JSON.stringify([e.title || "", e.summary || "", JSON.parse(JSON.stringify(view.collect()))])) {
    const when = draft.at ? new Date(draft.at).toLocaleString("ko-KR") : "";
    banner.append(h("div", { class: "draft-note" },
      h("span", {}, `저장하지 않고 닫은 글이 남아 있어요${when ? ` (${when})` : ""}.`),
      h("button", { type: "button", onclick: () => { mount(draft.data, draft.title || "", draft.summary || ""); banner.replaceChildren(); refresh(); } }, "이어서 쓰기"),
      h("button", { type: "button", onclick: () => { store.set(draftKey, ""); banner.replaceChildren(); } }, "버리기")));
  }

  const save = h("button", { class: "btn", type: "button" }, "저장");
  save.addEventListener("click", async () => {
    if (!String(e.title || "").trim()) { msg.textContent = "이름을 입력해 주세요."; nameInput.focus(); return; }
    if (r.id != null) {
      try {
        const cur = await q("archive:get", { id: r.id });
        if (cur.updated_at && e.updated_at && cur.updated_at !== e.updated_at
          && !confirm("이 문서를 연 뒤에 다른 쪽이 먼저 저장했어요.\n그대로 저장하면 그 수정이 덮어써집니다. 그래도 저장할까요?")) return;
      } catch { /* 확인에 실패하면 그대로 진행 */ }
    }
    const data = view.collect();
    const kw = data.groups.find((g) => g.style === "keywords");
    runSave(save, msg, {
      id: r.id ?? undefined, section: "characters", title: e.title, date: e.entry_date || "",
      tags: (kw?.keywords || []).join(","), category: e.category || "", summary: summaryInput.value.trim(), cover: data.profileImage || data.cardImage,
      fields: e.fields || "", body: e.body || "", data: JSON.stringify(data),
      visibility: vc.vis(), lockPassword: vc.lock(), sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, "characters", clearDraft);
  });
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  cancel.addEventListener("click", (ev) => {
    if (refresh() && !confirm("저장하지 않은 변경이 있어요. 버리고 나갈까요?")) { ev.preventDefault(); return; }
    clearDraft();
  });

  setRight("entry",
    h("div", { class: "editbar" },
      h("span", { class: "editbar-label" }, h("b", {}, "수정 중"), r.id != null ? ` · FILE No. ${pad(e.no ?? r.id)}` : " · 새 문서"),
      stateEl, save, cancel, removeButton(e, r.id, msg, clearDraft)),
    msg, banner,
    nameInput, summaryInput,
    h("div", { class: "docset" }, vc.node, h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "작은 숫자가 먼저 나옵니다. 이 번호가 #001, #002… 순서가 됩니다."))),
    holder);
}

// Archive 대화 작성 화면: 사이트 안에서 바로 말풍선을 쓰고, 사진을 붙여 넣고, 저장한다.
function renderChatEditor(e, r, vc, msg, cancelHref) {
  const draftKey = r.id != null ? `dk_chatdraft_${r.id}` : "dk_chatdraft_new";
  const readDraft = () => { try { return JSON.parse(store.get(draftKey)); } catch { return null; } };
  const deps = {
    upload: async (file) => (await uploadMedia(naru, file)).url,
    toast,
    onChange: () => refresh(),
  };

  const titleInput = h("input", { type: "text", class: "ie ie-title", maxlength: 200, placeholder: "대화 제목 (예: DM 001-100)", "aria-label": "제목",
    value: e.title || "", oninput: () => refresh() });
  const catSel = h("select", { "aria-label": "카테고리", onchange: () => refresh() });
  const cs = catsOf("archive") || [];
  const curCat = e.category || "";
  catSel.replaceChildren(h("option", { value: "" }, "(카테고리 없음)"),
    ...[...cs, ...(curCat && !cs.includes(curCat) ? [curCat] : [])].map((c) => h("option", { value: c }, c)));
  catSel.value = curCat;
  const dateInput = h("input", { type: "text", maxlength: 32, placeholder: "비워 두면 첫 말풍선 날짜", value: e.entry_date || "", "aria-label": "문서 날짜", oninput: () => refresh() });
  const sortInput = h("input", { type: "number", value: String(e.sort_order ?? 0), "aria-label": "정렬 순서", oninput: () => refresh() });

  const holder = h("div");
  let view;
  const mount = (chat) => {
    view = buildChatEditor(chat, deps);
    holder.replaceChildren(view.node);
  };
  mount(parseChat(e) || CHAT_DEFAULT());
  const snap = () => JSON.stringify([titleInput.value, catSel.value, dateInput.value, sortInput.value, view.collect()]);
  const saved = snap();

  const stateEl = h("span", { class: "state" }, "저장된 상태");
  function refresh() {
    const dirty = snap() !== saved;
    stateEl.textContent = dirty ? "● 저장 안 됨" : "저장된 상태";
    stateEl.classList.toggle("dirty", dirty);
    return dirty;
  }
  const writeDraft = () => {
    if (refresh()) store.set(draftKey, JSON.stringify({ title: titleInput.value, category: catSel.value, date: dateInput.value, chat: view.collect(), at: Date.now() }));
  };
  const timer = setInterval(() => { if (!holder.isConnected) { clearInterval(timer); return; } writeDraft(); }, 2500);
  const flush = () => { if (holder.isConnected) writeDraft(); };
  window.addEventListener("hashchange", writeDraft, { once: true });
  window.addEventListener("beforeunload", flush);
  const clearDraft = () => { store.set(draftKey, ""); clearInterval(timer); window.removeEventListener("hashchange", writeDraft); window.removeEventListener("beforeunload", flush); };

  const banner = h("div");
  const draft = readDraft();
  if (draft?.chat?.messages && JSON.stringify(draft.chat) !== JSON.stringify(view.collect())) {
    const when = draft.at ? new Date(draft.at).toLocaleString("ko-KR") : "";
    banner.append(h("div", { class: "draft-note" },
      h("span", {}, `저장하지 않고 닫은 대화가 남아 있어요${when ? ` (${when})` : ""}.`),
      h("button", { type: "button", onclick: () => {
        titleInput.value = draft.title || ""; catSel.value = draft.category || ""; dateInput.value = draft.date || "";
        mount(parseChat({ data: JSON.stringify(draft.chat) }) || CHAT_DEFAULT()); banner.replaceChildren(); refresh();
      } }, "이어서 쓰기"),
      h("button", { type: "button", onclick: () => { store.set(draftKey, ""); banner.replaceChildren(); } }, "버리기")));
  }

  const save = h("button", { class: "btn", type: "button" }, "저장");
  save.addEventListener("click", async () => {
    if (!titleInput.value.trim()) { msg.textContent = "제목을 입력해 주세요."; titleInput.focus(); return; }
    if (view.busy()) { msg.textContent = "이미지를 올리는 중이에요. 끝난 뒤 저장해 주세요."; return; }
    if (r.id != null) {
      try {
        const cur = await q("archive:get", { id: r.id });
        if (cur.updated_at && e.updated_at && cur.updated_at !== e.updated_at
          && !confirm("이 문서를 연 뒤에 다른 쪽이 먼저 저장했어요.\n그대로 저장하면 그 수정이 덮어써집니다. 그래도 저장할까요?")) return;
      } catch { /* 확인에 실패하면 그대로 진행 */ }
    }
    const chat = view.collect();
    runSave(save, msg, {
      id: r.id ?? undefined, section: "archive", title: titleInput.value.trim(),
      date: dateInput.value.trim() || view.firstDate(), tags: "", category: catSel.value,
      summary: `말풍선 ${chat.messages.length}개`, cover: "", fields: "", body: "", data: JSON.stringify(chat),
      visibility: vc.vis(), lockPassword: vc.lock(), sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, "archive", clearDraft);
  });
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  cancel.addEventListener("click", (ev) => {
    if (refresh() && !confirm("저장하지 않은 변경이 있어요. 버리고 나갈까요?")) { ev.preventDefault(); return; }
    clearDraft();
  });

  setRight("entry",
    h("div", { class: "editbar" },
      h("span", { class: "editbar-label" }, h("b", {}, "대화 작성"), r.id != null ? ` · FILE No. ${pad(e.no ?? r.id)}` : " · 새 문서"),
      stateEl, save, cancel, removeButton(e, r.id, msg, clearDraft)),
    msg, banner,
    titleInput,
    h("div", { class: "docset chatset" }, h("label", {}, "카테고리", catSel), h("label", {}, "문서 날짜", dateInput), vc.node,
      h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "번호는 날짜순으로 자동으로 매겨집니다. 특별히 필요할 때만 쓰세요."))),
    holder);
}

// Gallery 편집 화면: 제목·카테고리·날짜·태그·공개범위, 그리고 사진 여러 장(맨 앞 사진이 썸네일).
function renderGalleryEditor(e, r, vc, msg, cancelHref, sortInput) {
  const deps = {
    upload: async (file) => (await uploadMedia(naru, file)).url,
    toast,
    onChange: () => refresh(),
  };
  const titleInput = h("input", { type: "text", class: "ie ie-title", maxlength: 200, placeholder: "제목", "aria-label": "제목",
    value: e.title || "", oninput: () => refresh() });
  const cs = catsOf("gallery") || [];
  const curCat = e.category || "";
  const catSel = h("select", { "aria-label": "카테고리", onchange: () => refresh() },
    h("option", { value: "" }, "(카테고리 없음)"),
    ...[...cs, ...(curCat && !cs.includes(curCat) ? [curCat] : [])].map((c) => h("option", { value: c }, c)));
  catSel.value = curCat;
  const dateInput = h("input", { type: "text", maxlength: 32, placeholder: "2026-12-07", value: e.entry_date || "", "aria-label": "날짜", oninput: () => refresh() });
  const tagsInput = h("input", { type: "text", placeholder: "쉼표로 구분", value: e.tags || "", "aria-label": "태그", oninput: () => refresh() });
  sortInput.addEventListener("input", () => refresh());

  const view = buildGalleryEditor(galleryImages(e), deps);
  const snap = () => JSON.stringify([titleInput.value, catSel.value, dateInput.value, tagsInput.value, sortInput.value, view.collect()]);
  const saved = snap();

  const stateEl = h("span", { class: "state" }, "저장된 상태");
  function refresh() {
    const dirty = snap() !== saved;
    stateEl.textContent = dirty ? "● 저장 안 됨" : "저장된 상태";
    stateEl.classList.toggle("dirty", dirty);
    return dirty;
  }
  const warn = (ev) => { if (view.node.isConnected && refresh()) { ev.preventDefault(); ev.returnValue = ""; } };
  window.addEventListener("beforeunload", warn);

  const save = h("button", { class: "btn", type: "button" }, "저장");
  save.addEventListener("click", async () => {
    if (!titleInput.value.trim()) { msg.textContent = "제목을 입력해 주세요."; titleInput.focus(); return; }
    if (view.busy()) { msg.textContent = "사진을 올리는 중이에요. 끝난 뒤 저장해 주세요."; return; }
    if (r.id != null) {
      try {
        const cur = await q("archive:get", { id: r.id });
        if (cur.updated_at && e.updated_at && cur.updated_at !== e.updated_at
          && !confirm("이 문서를 연 뒤에 다른 쪽이 먼저 저장했어요.\n그대로 저장하면 그 수정이 덮어써집니다. 그래도 저장할까요?")) return;
      } catch { /* 확인에 실패하면 그대로 진행 */ }
    }
    const images = view.collect();
    runSave(save, msg, {
      id: r.id ?? undefined, section: "gallery", title: titleInput.value.trim(),
      date: dateInput.value.trim(), tags: tagsInput.value, category: catSel.value,
      summary: e.summary || "", cover: images[0] || "", fields: e.fields || "",
      body: stripBodyImages(e.body), data: JSON.stringify({ kind: "gallery", images }),
      visibility: vc.vis(), lockPassword: vc.lock(), sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, "gallery", () => window.removeEventListener("beforeunload", warn));
  });
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  cancel.addEventListener("click", (ev) => {
    if (refresh() && !confirm("저장하지 않은 변경이 있어요. 버리고 나갈까요?")) { ev.preventDefault(); return; }
    window.removeEventListener("beforeunload", warn);
  });

  setRight("entry",
    h("div", { class: "editbar" },
      h("span", { class: "editbar-label" }, h("b", {}, "사진 올리기"), r.id != null ? ` · FILE No. ${pad(e.no ?? r.id)}` : " · 새 문서"),
      stateEl, save, cancel, removeButton(e, r.id, msg, () => window.removeEventListener("beforeunload", warn))),
    msg,
    titleInput,
    h("div", { class: "docset chatset" }, h("label", {}, "카테고리", catSel), h("label", {}, "날짜", dateInput), h("label", {}, "태그", tagsInput), vc.node,
      h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "번호는 날짜순으로 자동으로 매겨집니다. 특별히 필요할 때만 쓰세요."))),
    view.node);
}

async function renderEditor(r) {
  if (!state.owner) {
    setRight("entry", h("div", { class: "empty" }, "오너로 접속해야 편집할 수 있습니다."));
    return;
  }
  let e = { section: r.section, title: "", entry_date: "", tags: "", category: "", summary: "", cover: "", fields: "", body: "", data: "", visibility: "owner", sort_order: 0, hasLock: false };
  if (r.id != null) {
    setRight("entry", h("div", { class: "skeleton" }, "LOADING…"));
    try { e = await q("archive:get", { id: r.id }); } catch (err) {
      setRight("entry", h("div", { class: "empty" }, describeError(err))); return;
    }
  }
  const sectionKey = e.section;
  renderTabs(sectionKey);
  await renderList(sectionKey, r.id ?? undefined);

  const vc = visibilityControls(e);
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  const saveBtn = h("button", { class: "btn", type: "submit" }, "저장");
  const cancelHref = r.id != null ? `#/s/${e.section}/${r.id}` : `#/s/${sectionKey}`;
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  const sortInput = h("input", { type: "number", value: String(e.sort_order ?? 0) });
  const titleInput = h("input", { type: "text", value: e.title, maxlength: 200, required: true });

  if (sectionKey === "characters") {
    renderCharacterEditor(e, r, vc, msg, sortInput, cancelHref);
    return;
  }

  // Archive: 새 문서와 대화 문서는 대화 작성기, 예전 일반 글은 기존 편집기
  if (sectionKey === "archive" && (r.id == null || parseChat(e))) {
    renderChatEditor(e, r, vc, msg, cancelHref);
    return;
  }

  // TRPG: 코코포리아 로그 가져오기 편집기
  if (sectionKey === "trpg") {
    let systems = [];
    try { systems = [...new Set((await loadList("trpg")).map((x) => x.category).filter(Boolean))]; } catch { /* 추천 없이 진행 */ }
    renderTrpgEditor({
      e, r, vc, msg, cancelHref, sortInput, systems,
      upload: (file) => uploadMedia(naru, file),
      toast, setRight, runSave, removeButton,
    });
    return;
  }

  // Gallery: 사진 모음 편집기 (예전 글은 대표 이미지 + 본문 사진을 사진 목록으로 바꿔 연다)
  if (sectionKey === "gallery") {
    renderGalleryEditor(e, r, vc, msg, cancelHref, sortInput);
    return;
  }

  // Writings: 보이는 그대로 쓰는 글 편집기 (예전 글은 마크다운을 바꿔서 연다)
  if (sectionKey === "writings") {
    let names = [];
    try { names = [...new Set((await loadList("writings")).map((x) => wmeta(x).series).filter(Boolean))]; } catch { /* 이름 추천 없이 진행 */ }
    renderWritingEditor({
      e, r, vc, msg, cancelHref, sortInput, cats: catsOf("writings") || [], seriesNames: names,
      upload: async (file) => (await uploadMedia(naru, file)).url,
      toast, q, setRight, runSave, removeButton,
    });
    return;
  }

  // Pair/Check: 페어틀·체크리스트 편집기 (이미지 올리기, 종류·상태·제작자·문항 수)
  if (sectionKey === "checklist") {
    renderCheckEditor({
      e, r, vc, msg, cancelHref, sortInput, cats: catsOf("checklist") || [], defaultCat: activeCat("checklist"),
      upload: async (file) => (await uploadMedia(naru, file)).url,
      toast, q, setRight, runSave, removeButton,
    });
    return;
  }

  // World: 개요·연표·설정 문서·AU/IF 카드 (보는 화면 그대로 바로 수정)
  if (sectionKey === "world" && worldKind(e)) {
    renderWorldEditor({ e, r, vc, msg, cancelHref, q, setRight, runSave, removeButton });
    return;
  }

  /* 일반 문서 편집기 */
  const f = {
    section: h("select", {}, SECTIONS.map((s) => h("option", { value: s.key }, `${s.code} ${s.label}`))),
    category: h("select", {}),
    date: h("input", { type: "text", value: e.entry_date, placeholder: "2026-12-07", maxlength: 32 }),
    tags: h("input", { type: "text", value: e.tags, placeholder: "쉼표로 구분: 경찰, 연구원" }),
    summary: h("input", { type: "text", value: e.summary, maxlength: 500 }),
    cover: h("input", { type: "text", value: e.cover, placeholder: "사진 올리기 버튼을 누르면 자동으로 채워집니다" }),
    fields: h("textarea", { placeholder: "이름: 디트리히 슈바르츠\n나이: 25" }),
    body: h("textarea", { class: "body" }),
  };
  f.section.value = e.section;
  f.fields.value = e.fields;
  f.body.value = e.body;

  // 카테고리 선택: 고른 분류의 카테고리 목록을 보여 준다.
  let curCat = e.category || "";
  f.category.addEventListener("change", () => { curCat = f.category.value; });
  const catLabel = h("label", {}, "카테고리", f.category,
    h("div", { class: "help" }, "목록 위쪽 탭에서 모아 볼 수 있어요. 목록은 게시판 화면의 “카테고리 편집”에서 바꿉니다."));
  const fillCats = () => {
    const cs = catsOf(f.section.value);
    catLabel.hidden = !cs;
    const keep = f.section.value === e.section ? curCat : "";
    const opts = [...(cs || []), ...(keep && !(cs || []).includes(keep) ? [keep] : [])];
    f.category.replaceChildren(h("option", { value: "" }, "(없음)"), ...opts.map((c) => h("option", { value: c }, c)));
    f.category.value = keep;
  };
  f.section.addEventListener("change", fillCats);
  fillCats();

  const insertAtCursor = (text) => {
    const t = f.body;
    const a = t.selectionStart ?? t.value.length;
    const b = t.selectionEnd ?? a;
    t.value = t.value.slice(0, a) + text + t.value.slice(b);
    t.selectionStart = t.selectionEnd = a + text.length;
    t.focus();
  };

  const form = h("form", { class: "editor", onsubmit: (ev) => {
    ev.preventDefault();
    runSave(saveBtn, msg, {
      id: r.id ?? undefined, section: f.section.value, title: titleInput.value, date: f.date.value.trim(),
      tags: f.tags.value, category: catsOf(f.section.value) ? f.category.value : "", summary: f.summary.value, cover: f.cover.value.trim(), fields: f.fields.value,
      body: f.body.value, data: e.data || "", visibility: vc.vis(), lockPassword: vc.lock(),
      sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, f.section.value);
  } },
    h("div", { class: "grid2" }, h("label", {}, "분류", f.section), h("label", {}, "날짜", f.date)),
    catLabel,
    h("label", {}, "제목", titleInput),
    vc.node,
    h("div", { class: "grid2" },
      h("label", {}, "태그", f.tags),
      h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "번호는 날짜순으로 자동으로 매겨집니다. 이 칸은 특별히 필요할 때만 쓰세요."))),
    h("label", {}, "한 줄 요약", f.summary),
    h("label", {}, "대표 이미지", f.cover,
      h("div", { style: "margin-top:.4rem" }, uploadButton("사진 올리기", "image/*", (url) => { f.cover.value = url; }))),
    h("label", {}, "정보 항목 (한 줄에 하나, “항목: 값”)", f.fields,
      h("div", { class: "help" }, "근력·민첩·정신·건강·외모·교육·체구·지능을 모두 숫자로 적으면 스테이터스 막대로 보입니다.")),
    h("label", {}, "본문", f.body,
      h("div", { style: "margin-top:.4rem" }, uploadButton("사진 넣기", "image/*", (url) => insertAtCursor(`\n![](${url})\n`))),
      h("div", { class: "help" }, "# 제목 · ## 소제목 · - 목록 · > 인용 · **굵게** · *기울임* · ![설명](이미지 주소) · [글자](주소) · --- 구분선")),
    h("div", { class: "bar-actions" }, saveBtn, cancel, removeButton(e, r.id, msg)),
    msg);

  setRight("entry", backLink(sectionKey),
    h("div", { class: "fileno" }, r.id != null ? `EDIT · FILE No. ${pad(e.no ?? r.id)}` : "NEW FILE"),
    h("h2", { class: "entry-title" }, r.id != null ? "문서 수정" : "새 문서"),
    form);
}

/* ───────── 대화상자 ───────── */
function openDialog(title, ...content) {
  const overlay = $("overlay");
  const close = () => { overlay.replaceChildren(); document.removeEventListener("keydown", onKey); };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  const card = h("div", { class: "card", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("button", { class: "close", type: "button", "aria-label": "닫기", onclick: close }, "×"),
    h("h2", {}, title), ...content);
  overlay.replaceChildren(h("div", { class: "modal", onmousedown: (ev) => { if (ev.target.classList.contains("modal")) close(); } }, card));
  card.querySelector("input")?.focus();
  return close;
}

// 카테고리 편집: 이름 바꾸기·순서·추가·삭제
function openCategoryDialog(section) {
  const items = [...(catsOf(section) || [])];
  const box = h("div");
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  const draw = () => {
    box.replaceChildren(...items.map((c, i) => h("div", { style: "display:flex;gap:.4rem;margin:.35rem 0;align-items:center" },
      h("input", { type: "text", value: c, maxlength: 40, "aria-label": `카테고리 ${i + 1}`, style: "flex:1;min-width:0", oninput: (ev) => { items[i] = ev.target.value; } }),
      h("button", { type: "button", class: "tool", "aria-label": "위로", onclick: () => { if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; draw(); } } }, "↑"),
      h("button", { type: "button", class: "tool", "aria-label": "아래로", onclick: () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; draw(); } } }, "↓"),
      h("button", { type: "button", class: "tool", "aria-label": "삭제", onclick: () => { items.splice(i, 1); draw(); } }, "삭제"))));
  };
  draw();
  let close;
  close = openDialog(`${SEC[section].label} 카테고리`,
    h("p", {}, "문서에 붙은 카테고리 이름은 그대로 남아요. 이름을 바꾸면 이미 그 이름으로 저장된 문서는 ALL에서만 보이니, 바꾼 뒤 해당 문서를 수정해서 다시 골라 주세요."),
    box,
    h("div", { class: "stack", style: "margin-top:.8rem" },
      h("button", { type: "button", class: "btn ghost", onclick: () => { items.push(""); draw(); box.lastChild?.querySelector("input")?.focus(); } }, "+ 카테고리 추가"),
      h("button", { type: "button", class: "btn", onclick: async () => {
        const clean = [...new Set(items.map((x) => x.trim()).filter(Boolean))];
        msg.textContent = "저장 중…";
        try {
          await saveSite("categories", JSON.stringify({ ...(state.site.categories || {}), [section]: clean }));
          close(); toast("카테고리를 저장했습니다."); render();
        } catch (err) { msg.textContent = describeError(err); }
      } }, "저장")),
    msg);
}

async function afterAuth(res, close, text) {
  state.token = res.token; state.owner = true; store.set("dk_token", res.token);
  invalidate(); await refreshCounts(); close(); toast(text); render();
}

function openLoginDialog() {
  const setup = !state.hasPassword;
  const pw = h("input", { type: "password", autocomplete: setup ? "new-password" : "current-password", placeholder: setup ? "새 비밀번호 (8자 이상)" : "비밀번호" });
  const pw2 = setup ? h("input", { type: "password", autocomplete: "new-password", placeholder: "비밀번호 확인" }) : null;
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  const btn = h("button", { class: "btn", type: "submit" }, setup ? "비밀번호 설정" : "접속");
  let close;
  const form = h("form", { onsubmit: async (ev) => {
    ev.preventDefault();
    if (setup && pw.value !== pw2.value) { msg.textContent = "비밀번호 확인이 일치하지 않습니다."; return; }
    btn.disabled = true; msg.textContent = "확인 중…";
    try {
      const res = await m(setup ? "archive:setup" : "archive:login", { password: pw.value });
      if (!res.ok) { msg.textContent = res.message; btn.disabled = false; pw.select(); return; }
      state.hasPassword = true;
      await afterAuth(res, close, setup ? "비밀번호를 설정했습니다." : "오너로 접속했습니다.");
    } catch (err) { msg.textContent = describeError(err); btn.disabled = false; }
  } }, pw, pw2, btn, msg);
  close = openDialog(setup ? "처음 비밀번호 설정" : "오너 권한으로 접속",
    h("p", {}, setup
      ? "이 비밀번호를 아는 사람(두 분)만 모든 문서를 열람·수정할 수 있습니다. 지금 정하는 사람이 사이트의 첫 오너가 되니, 배포 직후 바로 설정해 주세요."
      : "비밀번호를 입력하면 모든 문서를 열람하고 수정할 수 있습니다."),
    form);
}

function openPasswordDialog() {
  const oldPw = h("input", { type: "password", autocomplete: "current-password", placeholder: "현재 비밀번호" });
  const newPw = h("input", { type: "password", autocomplete: "new-password", placeholder: "새 비밀번호 (8자 이상)" });
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  let close;
  close = openDialog("오너 비밀번호 변경",
    h("p", {}, "변경하면 다른 기기의 오너 접속은 모두 끝나고, 새 비밀번호로 다시 접속해야 합니다."),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault(); msg.textContent = "변경 중…";
      try {
        const res = await m("archive:changePassword", { oldPassword: oldPw.value, newPassword: newPw.value });
        if (!res.ok) { msg.textContent = res.message; return; }
        await afterAuth(res, close, "비밀번호를 바꿨습니다.");
      } catch (err) { msg.textContent = describeError(err); }
    } }, oldPw, newPw, h("button", { class: "btn", type: "submit" }, "변경"), msg));
}

function openSettingsDialog() {
  const base = h("input", { type: "text", value: getImageBase(), placeholder: "https://사용자.github.io/저장소/", autocomplete: "off" });
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  let close;
  close = openDialog("사이트 설정",
    h("p", {}, "이미지 기준 주소: 문서에 assets/… 처럼 짧게 적은 이미지 경로의 앞에 붙는 주소입니다. 이미지를 다른 곳(GitHub 등)으로 옮기면 이 주소만 바꾸면 모든 문서가 따라갑니다. 비워 두면 이 사이트에 올린 파일을 씁니다."),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault(); msg.textContent = "저장 중…";
      try {
        await m("archive:setSetting", { key: "image_base", value: base.value });
        setImageBase(base.value); invalidate(); close(); toast("설정을 저장했습니다."); render();
      } catch (err) { msg.textContent = describeError(err); }
    } }, base, h("button", { class: "btn", type: "submit" }, "저장"), msg));
}

async function logout() {
  try { await m("archive:logout"); } catch { /* 이미 만료된 경우 */ }
  state.token = ""; state.owner = false; store.set("dk_token", "");
  invalidate(); await refreshCounts(); toast("오너 모드를 끝냈습니다. 지금은 방문자와 같은 화면입니다.");
  if (parseRoute().view === "edit") location.hash = "#/"; else render();
}

/* ───────── 백업 ───────── */
// 서버가 문서 크기를 보고 알아서 끊어 주므로, 빈 목록이 올 때까지 이어서 읽는다.
async function fetchAllRows(onProgress) {
  const rows = [];
  let after = 0;
  for (;;) {
    const batch = await q("archive:exportAll", { after });
    if (!batch.length) break;
    rows.push(...batch);
    onProgress?.(rows.length);
    after = batch[batch.length - 1].id;
  }
  return rows;
}

// 복원할 때 한 번에 보내는 양: 문서 5개 이하, 요청 하나 약 40KB 이하. 큰 문서는 조각으로 먼저 올린다.
async function chunkRows(rows, onWait) {
  const prepared = [];
  for (const r of rows) prepared.push(await prepareBig(r, onWait));
  const out = [];
  let cur = [], size = 0;
  for (const r of prepared) {
    const n = byteLen(JSON.stringify(r));
    if (cur.length && (cur.length >= 5 || size + n > 40000)) { out.push(cur); cur = []; size = 0; }
    cur.push(r); size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const stamp = () => new Date().toISOString().slice(0, 10).replaceAll("-", "");

function characterToMarkdown(r) {
  const d = parseData(r);
  if (!d) return "";
  const out = [];
  if (d.subtitle) out.push(`> ${d.subtitle}\n`);
  (d.facts || []).forEach((f) => out.push(`- ${f.label}: ${f.value}`));
  (d.groups || []).forEach((g) => {
    out.push(`\n#### ${g.title}\n`);
    if (g.style === "keywords") out.push((g.keywords || []).map((k) => `#${k}`).join(" "));
    else (g.items || []).forEach((it) => out.push(`- ${it.label}: ${it.value}${it.note ? ` ${it.note}` : ""}`));
  });
  (d.details || []).forEach((x) => {
    if (x.type === "section") { out.push(`\n#### ── ${x.title} ──\n`); return; }
    out.push(`\n**${x.title}**\n`);
    if (x.text) out.push(x.text);
    (x.images || []).forEach((p) => out.push(`![](${p})`));
  });
  if ((d.stats || []).length) out.push("\n#### STATUS\n", d.stats.map((s) => `- ${s.label}: ${s.value}`).join("\n"));
  (d.story || []).forEach((s) => out.push(`\n**${s.date ? `[${s.date}] ` : ""}${s.title}**\n`, s.text || ""));
  (d.memo || []).forEach((x) => out.push(`\n- ${x.date ? `${x.date} ` : ""}${x.text}`));
  return out.join("\n");
}

function toMarkdown(rows, rpPosts = []) {
  const parts = ["# DKade 아카이브 백업 (읽기용)\n"];
  for (const s of SECTIONS) {
    const list = rows.filter((r) => r.section === s.key);
    if (!list.length) continue;
    parts.push(`\n# ${s.code} ${s.label} — ${s.ko}\n`);
    for (const r of list) {
      parts.push(`\n## ${r.title}\n`);
      const wm = r.section === "writings" ? wmeta(r) : null;
      const meta = [`번호: ${r.id}`, r.entry_date && `날짜: ${r.entry_date}`, r.category && `카테고리: ${r.category}`,
        wm?.series && `시리즈: ${wm.series}${wm.ep != null ? ` ${wm.ep}화` : ""}`, wm?.src && `원문: ${wm.src}`,
        `공개: ${VIS[r.visibility]?.ko || r.visibility}`, r.tags && `태그: ${r.tags}`].filter(Boolean);
      parts.push(meta.join(" · ") + "\n");
      if (r.summary) parts.push(`> ${r.summary}\n`);
      if (r.section === "gallery") {
        const imgs = galleryImages(r);
        if (imgs.length) parts.push(imgs.map((u, i) => `사진 ${i + 1}${i === 0 ? " (썸네일)" : ""}: ${u}`).join("\n") + "\n");
      } else if (r.cover) parts.push(`대표 이미지: ${r.cover}\n`);
      if (r.fields) parts.push("\n" + r.fields.split("\n").map((l) => `- ${l}`).join("\n") + "\n");
      const wd = r.section === "world" ? worldToMarkdown(r) : "";
      if (wd) parts.push("\n" + wd + "\n");
      const ck = r.section === "checklist" ? ckToMarkdown(r) : "";
      if (ck) parts.push("\n" + ck + "\n");
      const chars = characterToMarkdown(r);
      if (chars) parts.push("\n" + chars + "\n");
      const trpg = r.section === "trpg" ? trpgToMarkdown(r) : "";
      if (trpg) parts.push("\n" + trpg + "\n");
      const chat = r.section === "archive" ? chatToMarkdown(r) : "";
      if (chat) parts.push("\n" + chat + "\n");
      const rp = r.section === "roleplay" ? rpToMarkdown(r, rpPosts) : "";
      if (rp) parts.push("\n" + rp + "\n");
      if (r.body) {
        const isHtml = r.section === "writings" && /"kind"\s*:\s*"writing"/.test(r.data || "");
        parts.push("\n" + (isHtml ? htmlToText(r.body) : r.body).replace(/^(#{1,3}) /gm, "#### ") + "\n");
      }
    }
  }
  return parts.join("\n");
}

function openBackupDialog() {
  const msg = h("div", { class: "msg", "aria-live": "polite" });
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  const run = async (fn) => {
    try { await fn(); } catch (err) { msg.textContent = describeError(err); if (!state.owner) renderTopbar(); }
  };
  const exportJson = () => run(async () => {
    const rows = await fetchAllRows((n) => { msg.textContent = `읽는 중… ${n}개`; });
    let settings = null;
    try { settings = await q("site:exportSettings"); } catch { /* 설정 없이도 문서 백업은 계속한다 */ }
    let rp = { board: null, posts: [] };
    try { rp = await rpBackupFetch((n) => { msg.textContent = `역극 글 읽는 중… ${n}개`; }); } catch { /* 역극 글 없이도 문서 백업은 계속한다 */ }
    download(`dkade-backup-${stamp()}.json`, JSON.stringify({ app: "dkade", version: 1, exportedAt: new Date().toISOString(), imageBase: getImageBase(), settings, rows, rpBoard: rp.board, rpPosts: rp.posts }, null, 1), "application/json");
    msg.textContent = `${rows.length}개 문서와 역극 글 ${rp.posts.length}개, 대문·재생목록·카테고리 설정을 백업 파일로 저장했습니다.`;
    await offerMedia({ rows, settings, rpPosts: rp.posts, rpBoard: rp.board }, true);
  });
  // 나루 서버에만 있는 미디어(이미지·GIF·음악·영상)를 깃헙 media 폴더에도 저장할지 정하는 창
  const offerMedia = async (sources, onlyIfNew) => {
    const opened = await openMediaSave({
      sources, cfg: state.site.mediamap, onlyIfNew,
      save: (text) => saveSite("mediamap", text), toast, openDialog,
      secLabel: (s) => SEC[s]?.label || s,
    });
    if (!opened && onlyIfNew) msg.textContent += " 새로 정할 나루 미디어는 없어요.";
  };
  const mediaOnly = () => run(async () => {
    const rows = await fetchAllRows((n) => { msg.textContent = `읽는 중… ${n}개`; });
    let settings = null;
    try { settings = await q("site:exportSettings"); } catch { /* 설정 없이 계속한다 */ }
    let rp = { board: null, posts: [] };
    try { rp = await rpBackupFetch(); } catch { /* 역극 없이 계속한다 */ }
    msg.textContent = "";
    await offerMedia({ rows, settings, rpPosts: rp.posts, rpBoard: rp.board }, false);
  });
  const exportMd = () => run(async () => {
    const rows = await fetchAllRows((n) => { msg.textContent = `읽는 중… ${n}개`; });
    let rp = { posts: [] };
    try { rp = await rpBackupFetch(); } catch { /* 역극 글 없이 계속한다 */ }
    download(`dkade-readable-${stamp()}.md`, toMarkdown(rows, rp.posts), "text/markdown");
    msg.textContent = `${rows.length}개 문서를 읽기용 텍스트로 저장했습니다.`;
  });
  file.addEventListener("change", () => run(async () => {
    const f = file.files[0];
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch { msg.textContent = "백업 파일을 읽을 수 없습니다."; return; }
    const rows = Array.isArray(data?.rows) ? data.rows : null;
    if (!rows) { msg.textContent = "DKade 백업 파일이 아닙니다."; return; }
    if (!confirm(`${rows.length}개 문서를 복원합니다. 같은 번호의 문서는 백업 내용으로 덮어씁니다. 계속할까요?`)) return;
    let done = 0;
    const wait = () => { msg.textContent = `잠시 쉬는 중… (${done}/${rows.length})`; };
    msg.textContent = "복원 준비 중…";
    for (const chunk of await chunkRows(rows, wait)) {
      await withRetry(() => m("archive:importRows", { rows: chunk }), wait);
      done += chunk.length;
      msg.textContent = `복원 중… ${done}/${rows.length}`;
    }
    let extra = "";
    if ((Array.isArray(data.rpPosts) && data.rpPosts.length) || data.rpBoard) {
      try {
        await rpBackupRestore({ board: data.rpBoard, posts: data.rpPosts || [] }, (n) => { msg.textContent = `역극 글 복원 중… ${n}개`; });
      } catch { extra += " (역극 글은 복원하지 못했어요.)"; }
    }
    if (data.settings && typeof data.settings === "object") {
      try { await m("site:restoreSettings", { settings: data.settings }); extra += " 대문·재생목록·카테고리 설정은 새로고침하면 보여요."; } catch { extra += " (대문·재생목록·카테고리 설정은 복원하지 못했어요.)"; }
    }
    invalidate(); await refreshCounts(); render();
    msg.textContent = `${rows.length}개 문서를 복원했습니다.${extra}`;
  }));
  openDialog("백업",
    h("p", {}, "문서를 내 컴퓨터에 파일로 저장해 두세요. 서비스가 바뀌거나 사라져도 내 파일은 남습니다. 저장한 파일은 클라우드나 외장 저장소에도 나눠 두는 것을 권합니다."),
    h("div", { class: "stack" },
      h("button", { class: "btn", type: "button", onclick: exportJson }, "전체 백업 (.json) — 복원용"),
      h("button", { class: "btn ghost", type: "button", onclick: exportMd }, "읽기용 텍스트 (.md)"),
      h("button", { class: "btn ghost", type: "button", onclick: mediaOnly }, "미디어 보관 (나루 파일 → 깃헙)"),
      h("button", { class: "btn ghost", type: "button", onclick: () => file.click() }, "백업 파일에서 복원")),
    h("p", { style: "margin-top:1rem;font-size:.76rem" }, "※ .json 백업에는 비밀번호 공개 문서의 열람 비밀번호 해시가 들어 있으니 다른 사람에게 보내지 마세요. 이미지 파일은 포함되지 않으므로 원본은 따로 보관해 주세요."),
    file, msg);
}

/* ───────── 메인 렌더 ───────── */
let renderToken = 0;
async function render() {
  const my = ++renderToken;
  const r = parseRoute();
  if (!state.opened) openFolder(false);
  renderTopbar();
  renderTabs(r.section || null);
  bgm?.refresh();
  const stale = () => my !== renderToken;

  if (r.view === "home") {
    renderToc(); renderIntro();
  } else if (r.view === "section") {
    await renderList(r.section);
    if (stale()) return;
    if (r.section === "gallery") await renderGalleryGrid();
    else if (r.section === "world") await renderWorldHub();
    else renderWelcome(r.section);
  } else if (r.view === "entry") {
    await Promise.all([renderList(r.section, r.id), renderEntry(r.section, r.id)]);
  } else if (r.view === "edit") {
    await renderEditor(r);
    if (stale()) return;
    renderTopbar();
  }
  document.title = `${r.section ? SEC[r.section].label + " · " : ""}DKade · Private Archive`;
}

/* ───────── 표지 ───────── */
function openFolder(animate) {
  state.opened = true;
  store.sset("dk_open", "1");
  const cover = $("cover");
  const reveal = () => { cover.hidden = true; $("folder").hidden = false; };
  if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    cover.classList.add("opening");
    setTimeout(reveal, 760);
  } else reveal();
}

function closeFolder() {
  state.opened = false;
  store.sset("dk_open", "");
  const cover = $("cover");
  $("folder").hidden = true;
  cover.hidden = false;
  requestAnimationFrame(() => cover.classList.remove("opening"));
}

$("open-btn").addEventListener("click", () => { openFolder(true); render(); });
$("close-btn").addEventListener("click", closeFolder);
window.addEventListener("hashchange", render);

// 표지에 엠보스 이미지가 있으면 글자 대신 쓴다.
const probe = new Image();
probe.onload = () => $("emboss").classList.add("has-img");
probe.src = "assets/emboss.png";

// Roleplay(한줄역극란)가 이 파일의 도구를 쓸 수 있게 건네 준다.
initRoleplay({
  q, m, toast, setRight, markFor, describeError, go,
  isOwner: () => state.owner,
  backLink: () => backLink("roleplay"),
  uploadMedia: (file) => uploadMedia(naru, file),
  changed: async () => { invalidate(); await refreshCounts(); },
  reload: () => render(),
  refreshLeft: () => renderList("roleplay", parseRoute().id),
});

(async function boot() {
  state.opened = store.sget("dk_open") === "1" || location.hash.length > 2;
  if (state.opened) { $("cover").hidden = true; $("folder").hidden = false; }
  await Promise.all([refreshStatus(), refreshSite()]);
  await refreshCounts();
  // BGM 리모컨: 사이트 전체에서 하나. 시작은 정지 상태이고 재생은 방문자가 누른다.
  bgm = initBgm({
    getData: () => state.site.bgm,
    save: (value) => saveSite("bgm", value),
    isOwner: () => state.owner,
    toast,
  });
  if (state.opened) render();
  else renderTopbar();
})();
