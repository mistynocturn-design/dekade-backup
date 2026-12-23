// Writings(글 서재): 글 정보, 안전한 HTML 정리, 삽화(슬라이드·일반) 보기, 보이는 그대로 쓰는 글 편집기.
// 목록·이전/다음 이동·원문 단추는 wlist.js (아래에서 다시 내보낸다).
// 저장 형태: entries.body = 정리된 HTML, entries.data = { kind:"writing", series, ep, src }
//   - 삽화 묶음은 <div class="w-pics" data-mode="stack|slide"><img src=…>…</div>
//   - 예전 글(마크다운 본문)은 data.kind 가 없으므로 그대로 읽히고, 편집기를 열면 HTML로 바뀌어 열린다.
import { h, pad, imgUrl, safeUrl, renderMarkdown } from "./util.js";
import { openChatViewer } from "./chat.js";

export { writingRows, writingView } from "./wlist.js";

/* ───────── 공통 ───────── */
export const isSeriesCat = (c) => /^(series|시리즈|연작)$/i.test(String(c || "").trim());
const LEGACY_TITLE = /^(.+?)\s*[-–—:·]\s*(\d+)\s*화\s*(.*)$/;

export const FONTS = [
  ["명조", "Noto Serif KR", "serif"], ["나눔명조", "Nanum Myeongjo", "serif"], ["고운바탕", "Gowun Batang", "serif"],
  ["고딕", "Noto Sans KR", "sans-serif"], ["고운돋움", "Gowun Dodum", "sans-serif"], ["페이퍼로지", "Paperlogy", "sans-serif"],
  ["타자기", "Special Elite", "monospace"], ["고정폭", "IBM Plex Mono", "monospace"],
];

// 글 정보(시리즈 이름·회차·원문 주소). 목록 줄(e.w)과 문서(e.data) 모두에서 읽는다.
export function wmeta(e) {
  let d = null;
  try { const p = JSON.parse(e?.data || ""); if (p && p.kind === "writing") d = p; } catch { /* 예전 글 */ }
  const w = e?.w || {};
  let series = String((d ? d.series : w.series) ?? "").trim();
  let ep = d ? d.ep : w.ep;
  ep = Number.isFinite(ep) ? ep : null;
  const src = String((d ? d.src : w.src) ?? "");
  if (!series && !d && isSeriesCat(e?.category)) {
    const m = String(e?.title || "").match(LEGACY_TITLE);
    if (m) { series = m[1].trim(); ep = Number(m[2]); }
  }
  return { series, ep, src, img: !!w.img };
}

// 시리즈 제목 줄에서 "편지 - 1화" 같은 앞부분을 덜어 낸다 (회차는 따로 보이므로)
export function shortTitle(title, series) {
  let t = String(title || "");
  if (series && t.startsWith(series)) {
    const rest = t.slice(series.length).replace(/^\s*[-–—:·]\s*/, "").replace(/^\d+\s*화\s*[-–—:·]?\s*/, "").trim();
    if (rest) t = rest;
  }
  return t;
}

export const epLabel = (ep) => (ep == null ? "·" : `${ep}화`);
export const byEp = (a, b) => {
  const x = a.m.ep, y = b.m.ep;
  if (x != null && y != null && x !== y) return x - y;
  if ((x == null) !== (y == null)) return x == null ? 1 : -1;
  return (a.e.entry_date || "").localeCompare(b.e.entry_date || "") || a.e.id - b.e.id;
};

const ICON_IMG = `<svg viewBox="0 0 16 14" width="13" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="1.2" width="14" height="11.6" rx="1.8"/><circle cx="5.2" cy="5" r="1.3"/><path d="M1.8 11.4l3.7-3.6 2.6 2.5 2.2-2 3.9 3.6"/></svg>`;
export const imgIcon = () => {
  const s = h("span", { class: "w-ico", title: "삽화가 있는 글", "aria-label": "삽화 있음" });
  s.innerHTML = ICON_IMG;
  return s;
};

/* ───────── 안전한 HTML 정리 (저장할 때와 보여 줄 때 모두 거친다) ───────── */
const OK_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\))$/i;
function cssColor(v) {
  const s = String(v || "").trim();
  if (!OK_COLOR.test(s) || /^rgba\(.*,\s*0\s*\)$/.test(s)) return "";
  return s;
}
const fontName = (v) => {
  const first = String(v || "").split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  return FONTS.find(([, n]) => n.toLowerCase() === first) || null;
};
const INLINE_TAGS = new Set(["strong", "em", "u", "s", "span", "a", "br"]);
const TAG_MAP = { B: "strong", STRONG: "strong", I: "em", EM: "em", U: "u", S: "s", STRIKE: "s", DEL: "s" };
const BLOCK_CHILD = "p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,hr,table,pre,figure,section,article";
const ALIGN = new Set(["left", "center", "right"]);

function setStyle(el, props) {
  const css = Object.entries(props).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(";");
  if (css) el.setAttribute("style", css);
}

// 글자색·배경색·서체만 허용된 모양으로 다시 만든다. 없으면 null.
function styleSpan(src) {
  const st = src.style || {};
  const color = cssColor(st.color), bg = cssColor(st.backgroundColor), ff = fontName(st.fontFamily);
  if (!color && !bg && !ff) return null;
  const sp = document.createElement("span");
  setStyle(sp, { color, "background-color": bg, "font-family": ff ? `"${ff[1]}",${ff[2]}` : "" });
  return sp;
}

function wrapStyled(src, kids) {
  // <span style=…> 한 개를 굵게·기울임·밑줄·삭선(스타일로 온 것) + 글자색·배경색·서체로 다시 만든다.
  const node = styleSpan(src);
  const st = src.style || {};
  const fw = String(st.fontWeight || "");
  const deco = String(st.textDecorationLine || st.textDecoration || "");
  const chain = [];
  if (fw === "bold" || Number(fw) >= 600) chain.push("strong");
  if (st.fontStyle === "italic") chain.push("em");
  if (/underline/.test(deco)) chain.push("u");
  if (/line-through/.test(deco)) chain.push("s");
  let outer = node, inner = node;
  for (const t of chain) {
    const el = document.createElement(t);
    if (inner) inner.append(el); else outer = el;
    inner = el;
  }
  if (!outer) return null;
  kids(inner);
  return outer;
}

function walk(src, out) {
  for (const n of [...src.childNodes]) {
    if (n.nodeType === 3) { out.append(document.createTextNode(n.nodeValue)); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|NOSCRIPT|TEMPLATE|HEAD|META|LINK|SVG|FORM|INPUT|BUTTON|TEXTAREA|SELECT)$/.test(tag)) continue;
    if (tag === "BR") { out.append(document.createElement("br")); continue; }
    if (tag === "HR") { out.append(document.createElement("hr")); continue; }
    if (tag === "IMG") {
      const src2 = safeUrl(n.getAttribute("src"));
      if (src2) { const i = document.createElement("img"); i.setAttribute("src", src2); out.append(i); }
      continue;
    }
    if (tag === "DIV" && (n.classList.contains("w-pics") || n.classList.contains("w-block"))) {
      const pics = document.createElement("div");
      pics.className = "w-pics";
      pics.dataset.mode = n.dataset.mode === "slide" ? "slide" : "stack";
      const urls = [...n.querySelectorAll("img")].map((i) => safeUrl(i.getAttribute("data-url") || i.getAttribute("src"))).filter(Boolean);
      for (const u of urls) { const i = document.createElement("img"); i.setAttribute("src", u); pics.append(i); }
      if (urls.length) out.append(pics);
      continue;
    }
    const wrapAlign = (el) => {
      const a = n.style?.textAlign || n.getAttribute("align");
      if (ALIGN.has(a)) el.setAttribute("style", `text-align:${a}`);
      return el;
    };
    if (/^H[1-6]$/.test(tag)) { const el = wrapAlign(document.createElement(tag === "H1" || tag === "H2" ? "h2" : "h3")); walk(n, el); out.append(el); continue; }
    if (tag === "P" || tag === "DIV" || tag === "SECTION" || tag === "ARTICLE" || tag === "FIGURE") {
      if (n.querySelector(BLOCK_CHILD)) { walk(n, out); continue; }
      const el = wrapAlign(document.createElement("p")); walk(n, el); out.append(el); continue;
    }
    if (tag === "BLOCKQUOTE") { const el = wrapAlign(document.createElement("blockquote")); walk(n, el); out.append(el); continue; }
    if (tag === "UL" || tag === "OL" || tag === "LI") { const el = document.createElement(tag.toLowerCase()); walk(n, el); out.append(el); continue; }
    if (tag === "A") {
      const href = safeUrl(n.getAttribute("href"));
      if (href) { const a = document.createElement("a"); a.setAttribute("href", href); walk(n, a); out.append(a); } else walk(n, out);
      continue;
    }
    if (TAG_MAP[tag]) {
      // <b style="color:…"> 처럼 서식이 한 태그에 같이 온 경우: 색·서체는 바깥 span으로 옮긴다.
      const el = document.createElement(TAG_MAP[tag]);
      walk(n, el);
      const sp = styleSpan(n);
      if (sp) { sp.append(el); out.append(sp); } else out.append(el);
      continue;
    }
    if (tag === "FONT") {
      const color = cssColor(n.getAttribute("color")), ff = fontName(n.getAttribute("face"));
      if (color || ff) { const sp = document.createElement("span"); setStyle(sp, { color, "font-family": ff ? `"${ff[1]}",${ff[2]}` : "" }); walk(n, sp); out.append(sp); } else walk(n, out);
      continue;
    }
    if (tag === "SPAN") {
      const wrapped = wrapStyled(n, (target) => walk(n, target));
      if (wrapped) out.append(wrapped); else walk(n, out);
      continue;
    }
    walk(n, out); // 알 수 없는 태그는 벗기고 안의 글만 남긴다
  }
}

// 맨 위 칸에 흩어진 글자·인라인 요소를 문단으로 감싸고, 문단 속 이미지는 "일반" 삽화 묶음으로 꺼낸다.
function normalize(root) {
  const kids = [...root.childNodes];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const blank = run.every((n) => n.nodeType === 3 && !n.nodeValue.trim());
    if (!blank) {
      const p = document.createElement("p");
      run[0].before(p);
      p.append(...run);
    } else run.forEach((n) => n.remove());
    run = [];
  };
  for (const n of kids) {
    const inline = n.nodeType === 3 || (n.nodeType === 1 && INLINE_TAGS.has(n.tagName.toLowerCase()));
    if (inline) run.push(n); else flush();
  }
  flush();
  for (const top of [...root.children]) {
    if (top.classList.contains("w-pics")) continue;
    const imgs = [...top.querySelectorAll("img")];
    if (!imgs.length) continue;
    const pics = document.createElement("div");
    pics.className = "w-pics"; pics.dataset.mode = "stack";
    imgs.forEach((i) => { pics.append(i); });
    top.after(pics);
    if (!top.textContent.trim() && !top.querySelector("hr")) top.remove();
  }
  while (root.lastElementChild && root.lastElementChild.tagName === "P" && !root.lastElementChild.textContent.trim() && !root.lastElementChild.querySelector("img")) root.lastElementChild.remove();
}

export function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${String(html || "")}</body>`, "text/html");
  const out = document.createElement("div");
  walk(doc.body, out);
  normalize(out);
  return out;
}

export const htmlToText = (html) => {
  const root = cleanHtml(html);
  const parts = [];
  const inl = (n) => {
    if (n.nodeType === 3) return n.nodeValue;
    const t = n.tagName?.toLowerCase();
    const inner = [...n.childNodes].map(inl).join("");
    if (t === "br") return "\n";
    if (t === "strong") return `**${inner}**`;
    if (t === "em") return `*${inner}*`;
    if (t === "a") return `[${inner}](${n.getAttribute("href")})`;
    return inner;
  };
  for (const n of root.children) {
    const t = n.tagName.toLowerCase();
    if (n.classList.contains("w-pics")) parts.push([...n.querySelectorAll("img")].map((i) => `![](${i.getAttribute("src")})`).join("\n") + (n.dataset.mode === "slide" ? "\n(슬라이드)" : ""));
    else if (t === "h2") parts.push(`## ${n.textContent}`);
    else if (t === "h3") parts.push(`### ${n.textContent}`);
    else if (t === "hr") parts.push("---");
    else if (t === "blockquote") parts.push([...n.childNodes].map(inl).join("").split("\n").map((l) => `> ${l}`).join("\n"));
    else if (t === "ul" || t === "ol") parts.push([...n.children].map((li, i) => `${t === "ol" ? `${i + 1}.` : "-"} ${[...li.childNodes].map(inl).join("")}`).join("\n"));
    else parts.push([...n.childNodes].map(inl).join(""));
  }
  return parts.join("\n\n");
};

/* ───────── 보기: 삽화 묶음 ───────── */
function stackPics(urls) {
  return h("div", { class: "w-stack" }, urls.map((u, i) =>
    h("figure", { class: "w-fig" }, h("img", { src: u, alt: "", loading: "lazy", decoding: "async", onclick: () => openChatViewer(urls, i) }))));
}

function slidePics(urls) {
  if (urls.length < 2) return stackPics(urls);
  const track = h("div", { class: "ws-track" }, urls.map((u, i) =>
    h("div", { class: "ws-slide" }, h("img", { src: u, alt: "", loading: i < 2 ? "eager" : "lazy", decoding: "async", onclick: () => openChatViewer(urls, i) }))));
  const count = h("span", { class: "ws-count" }, `1 / ${urls.length}`);
  const dots = h("span", { class: "ws-dots" }, urls.map((_, i) => h("button", { type: "button", class: "ws-dot", "aria-label": `${i + 1}번째 사진`, onclick: () => to(i) })));
  const prev = h("button", { type: "button", class: "ws-nav prev", "aria-label": "이전 사진", onclick: () => to(cur() - 1) }, "‹");
  const next = h("button", { type: "button", class: "ws-nav next", "aria-label": "다음 사진", onclick: () => to(cur() + 1) }, "›");
  const cur = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const to = (i) => track.scrollTo({ left: Math.max(0, Math.min(urls.length - 1, i)) * track.clientWidth, behavior: "smooth" });
  const sync = () => {
    const i = cur();
    count.textContent = `${i + 1} / ${urls.length}`;
    [...dots.children].forEach((d, k) => d.classList.toggle("on", k === i));
    prev.disabled = i <= 0; next.disabled = i >= urls.length - 1;
  };
  track.addEventListener("scroll", () => requestAnimationFrame(sync), { passive: true });
  const box = h("div", { class: "w-slider", tabindex: "0", "aria-roledescription": "슬라이드", onkeydown: (ev) => {
    if (ev.key === "ArrowLeft") { ev.preventDefault(); to(cur() - 1); } else if (ev.key === "ArrowRight") { ev.preventDefault(); to(cur() + 1); }
  } }, h("div", { class: "ws-stage" }, track, prev, next), h("div", { class: "ws-foot" }, dots, count));
  sync();
  return box;
}

export function renderWritingBody(e) {
  let isHtml = false;
  try { isHtml = JSON.parse(e.data || "")?.kind === "writing"; } catch { /* 예전 글 */ }
  if (!isHtml) {
    // 예전 글: 마크다운 본문 (대표 이미지가 있으면 맨 위에)
    const root = h("div", { class: "wlegacy" });
    const cover = imgUrl(e.cover);
    if (cover) root.append(stackPics([cover]));
    root.append(e.body ? renderMarkdown(e.body) : h("div", { class: "empty" }, "아직 본문이 없습니다."));
    root.querySelectorAll(".prose img").forEach((i) => { i.style.filter = "none"; });
    return root;
  }
  const root = h("div", { class: "prose wprose" });
  const c = cleanHtml(e.body);
  if (!c.childNodes.length) { root.append(h("div", { class: "empty" }, "아직 본문이 없습니다.")); return root; }
  for (const n of [...c.childNodes]) {
    if (n.classList?.contains("w-pics")) {
      const urls = [...n.querySelectorAll("img")].map((i) => imgUrl(i.getAttribute("src"))).filter(Boolean);
      if (urls.length) root.append(n.dataset.mode === "slide" ? slidePics(urls) : stackPics(urls));
    } else root.append(n);
  }
  root.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
  return root;
}

/* ───────── 편집기 ───────── */
const SWATCH_TEXT = ["#0e0e0e", "#6c6962", "#a13a3a", "#c0652b", "#8a6d2f", "#2f6b4f", "#2f5d8a", "#6b4a8a", "#ffffff"];
const SWATCH_BG = ["#fff3a8", "#ffd9d9", "#ffe4c7", "#dff3e0", "#d8ecff", "#e6dcf5", "#e0ddd3", "#1a1a1a"];
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

function mdToHtml(e) {
  const root = h("div");
  const cover = imgUrl(e.cover);
  if (cover) root.append(h("div", { class: "w-pics", "data-mode": "stack" }, h("img", { src: e.cover })));
  if (e.body) root.append(renderMarkdown(e.body));
  return root.innerHTML;
}

// deps: { e, r, vc, msg, cancelHref, sortInput, cats, seriesNames, upload(file), toast, q, setRight, runSave, removeButton }
export function renderWritingEditor(deps) {
  const { e, r, vc, msg, cancelHref, sortInput, cats, seriesNames, upload, toast, q, setRight, runSave, removeButton } = deps;
  const meta = wmeta(e);
  let isHtml = false;
  try { isHtml = JSON.parse(e.data || "")?.kind === "writing"; } catch { /* */ }
  const html0 = isHtml ? (e.body || "") : mdToHtml(e);
  const draftKey = r.id != null ? `dk_wdraft_${r.id}` : "dk_wdraft_new";
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(draftKey) || "null"); } catch { return null; } },
    set(v) { try { localStorage.setItem(draftKey, JSON.stringify(v)); } catch { /* 저장 불가 */ } },
    del() { try { localStorage.removeItem(draftKey); } catch { /* */ } },
  };

  /* --- 칸들 --- */
  const titleInput = h("input", { type: "text", class: "w-title-in", maxlength: 200, placeholder: "제목", "aria-label": "제목", value: e.title || "" });
  const curCat = e.category || "";
  const catSel = h("select", { "aria-label": "카테고리" }, h("option", { value: "" }, "(카테고리 없음)"),
    ...[...cats, ...(curCat && !cats.includes(curCat) ? [curCat] : [])].map((c) => h("option", { value: c }, c)));
  catSel.value = curCat;
  const dateInput = h("input", { type: "text", maxlength: 32, placeholder: "2026-12-07", value: e.entry_date || "", "aria-label": "날짜" });
  const tagsInput = h("input", { type: "text", placeholder: "쉼표로 구분", value: e.tags || "", "aria-label": "태그" });
  const summaryInput = h("input", { type: "text", maxlength: 500, placeholder: "목록에 작게 보일 한 줄 소개 (비워도 됩니다)", value: e.summary || "", "aria-label": "한 줄 소개" });
  const srcInput = h("input", { type: "text", maxlength: 500, placeholder: "https://… (포스타입 등 원문 주소. 비워도 됩니다)", value: meta.src || "", "aria-label": "원문 주소" });
  const listId = `wser-${Math.random().toString(36).slice(2, 7)}`;
  const seriesInput = h("input", { type: "text", maxlength: 100, list: listId, placeholder: "시리즈 이름 (예: 편지)", value: meta.series || "", "aria-label": "시리즈 이름" });
  const epInput = h("input", { type: "number", min: "0", step: "1", placeholder: "회차", value: meta.ep != null ? String(meta.ep) : "", "aria-label": "회차" });
  const seriesBox = h("div", { class: "w-seriesbox" },
    h("label", {}, "시리즈 이름", seriesInput, h("datalist", { id: listId }, seriesNames.map((n) => h("option", { value: n })))),
    h("label", {}, "회차", epInput, h("div", { class: "help" }, "같은 시리즈 이름의 글끼리 목록에서 한 줄로 묶이고, 이전화·다음화로 이어집니다.")));
  const syncSeries = () => { seriesBox.hidden = !(isSeriesCat(catSel.value) || (seriesInput.value.trim() && !catSel.value)); };
  catSel.addEventListener("change", syncSeries);
  syncSeries();

  /* --- 글 칸 --- */
  const ed = h("div", { class: "w-editor prose wprose", contenteditable: "true", spellcheck: "false", role: "textbox", "aria-multiline": "true",
    "aria-label": "글 본문" });
  const status = h("span", { class: "wt-status", "aria-live": "polite" });
  let busy = 0;

  /* 삽화 묶음 (편집기 안에서는 끌어 옮기지 않고 단추로 다룬다) */
  function makeBlock(urls, mode) {
    const blk = h("div", { class: "w-block", contenteditable: "false", "data-mode": mode === "slide" ? "slide" : "stack" });
    const bar = h("div", { class: "wb-bar" });
    const imgs = h("div", { class: "wb-imgs" });
    const label = h("span", { class: "wb-label" });
    const pickInput = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
    const modeBtn = (m, text) => h("button", { type: "button", class: "wb-mode", "data-m": m, onclick: () => { blk.dataset.mode = m; draw(); touch(); } }, text);
    const draw = () => {
      const list = [...imgs.querySelectorAll("img")];
      label.textContent = `삽화 ${list.length}장`;
      bar.querySelectorAll(".wb-mode").forEach((b) => b.classList.toggle("on", b.dataset.m === blk.dataset.mode));
      blk.classList.toggle("is-slide", blk.dataset.mode === "slide");
      imgs.querySelectorAll(".wb-img").forEach((f, i, all) => {
        f.querySelector(".l").disabled = i === 0; f.querySelector(".r").disabled = i === all.length - 1;
      });
    };
    const addImg = (u) => {
      const fig = h("figure", { class: "wb-img" },
        h("img", { src: imgUrl(u), alt: "", "data-url": u, draggable: "false" }),
        h("div", { class: "wb-tools" },
          h("button", { type: "button", class: "l", "aria-label": "앞으로", onclick: () => { fig.previousElementSibling?.before(fig); draw(); touch(); } }, "←"),
          h("button", { type: "button", class: "r", "aria-label": "뒤로", onclick: () => { fig.nextElementSibling?.after(fig); draw(); touch(); } }, "→"),
          h("button", { type: "button", class: "x", "aria-label": "사진 빼기", onclick: () => { fig.remove(); if (!imgs.children.length) blk.remove(); else draw(); touch(); } }, "×")));
      imgs.append(fig);
    };
    pickInput.addEventListener("change", async () => {
      const files = [...pickInput.files]; pickInput.value = "";
      for (const f of files) { const u = await uploadOne(f); if (u) { addImg(u); draw(); touch(); } }
    });
    bar.append(label, modeBtn("stack", "일반"), modeBtn("slide", "슬라이드"),
      h("button", { type: "button", class: "wb-plus", onclick: () => pickInput.click() }, "+ 사진"),
      h("button", { type: "button", class: "wb-mv", "aria-label": "위로", onclick: () => { blk.previousElementSibling?.before(blk); touch(); } }, "↑"),
      h("button", { type: "button", class: "wb-mv", "aria-label": "아래로", onclick: () => { blk.nextElementSibling?.after(blk); ensureTail(); touch(); } }, "↓"),
      h("button", { type: "button", class: "wb-del", onclick: () => { blk.remove(); ensureTail(); touch(); } }, "삭제"), pickInput);
    urls.forEach(addImg);
    blk.append(bar, imgs);
    draw();
    return blk;
  }

  const ensureTail = () => {
    const last = ed.lastElementChild;
    if (!last || last.classList.contains("w-block")) ed.append(h("p", {}, h("br")));
  };
  // 편집기 안의 .w-pics(붙여 넣기 등으로 생긴 것)를 편집용 블록으로 바꾼다
  const hydrate = () => {
    ed.querySelectorAll("div.w-pics").forEach((d) => {
      const urls = [...d.querySelectorAll("img")].map((i) => i.getAttribute("src")).filter(Boolean);
      d.replaceWith(urls.length ? makeBlock(urls, d.dataset.mode) : document.createComment(""));
    });
    ensureTail();
  };
  const load = (html) => {
    const c = cleanHtml(html);
    ed.replaceChildren(...c.childNodes);
    if (!ed.childNodes.length) ed.append(h("p", {}, h("br")));
    hydrate();
  };
  load(html0);

  function serialize() {
    const clone = ed.cloneNode(true);
    clone.querySelectorAll(".w-block").forEach((b) => {
      const d = h("div", { class: "w-pics", "data-mode": b.dataset.mode });
      b.querySelectorAll(".wb-img img").forEach((i) => d.append(h("img", { src: i.getAttribute("data-url") || "" })));
      b.replaceWith(d);
    });
    return cleanHtml(clone.innerHTML).innerHTML;
  }

  /* --- 선택 영역 --- */
  let saved = null;
  const onSel = () => {
    const s = getSelection();
    if (s.rangeCount && ed.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange();
    refreshToggles();
  };
  document.addEventListener("selectionchange", onSel);
  const restore = () => {
    ed.focus();
    if (!saved) return;
    const s = getSelection(); s.removeAllRanges(); s.addRange(saved);
  };
  const exec = (cmd, val = null, css = false) => {
    restore();
    try { document.execCommand("styleWithCSS", false, css); document.execCommand(cmd, false, val); } catch { /* */ }
    onSel(); touch();
  };
  const insertBlockAtCaret = (blk) => {
    restore();
    let top = null;
    const s = getSelection();
    if (s.rangeCount) { let n = s.anchorNode; while (n && n.parentNode !== ed) n = n.parentNode; top = n; }
    if (top && top.nodeType === 1 && top.tagName === "P" && !top.textContent.trim() && !top.querySelector("img")) { top.replaceWith(blk); }
    else if (top) top.after(blk); else ed.append(blk);
    ensureTail(); touch();
  };

  async function uploadOne(file) {
    busy++; status.textContent = "사진 올리는 중…";
    try { return await upload(file); }
    catch (err) { toast(err.message || "사진을 올리지 못했습니다."); return null; }
    finally { busy--; if (!busy) status.textContent = ""; }
  }
  async function addImages(files, mode) {
    const imgs = [...files].filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    const urls = [];
    for (let i = 0; i < imgs.length; i++) {
      status.textContent = `사진 올리는 중… ${i + 1}/${imgs.length}`;
      const u = await uploadOne(imgs[i]); if (u) urls.push(u);
    }
    status.textContent = "";
    if (urls.length) insertBlockAtCaret(makeBlock(urls, mode));
  }

  ed.addEventListener("paste", (ev) => {
    const files = [...(ev.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) { ev.preventDefault(); addImages(files, "stack"); return; }
    ev.preventDefault();
    const html = ev.clipboardData?.getData("text/html");
    const text = ev.clipboardData?.getData("text/plain") || "";
    let ins;
    if (html && html.trim()) ins = cleanHtml(html).innerHTML;
    else ins = text.replace(/\r/g, "").split("\n").map((l) => `<p>${l ? esc(l) : "<br>"}</p>`).join("");
    document.execCommand("insertHTML", false, ins);
    hydrate(); touch();
  });
  ed.addEventListener("dragover", (ev) => { if (ev.dataTransfer?.types?.includes("Files")) ev.preventDefault(); });
  ed.addEventListener("drop", (ev) => {
    const files = [...(ev.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) { ev.preventDefault(); addImages(files, "stack"); }
  });
  ed.addEventListener("focus", () => { try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch { /* */ } });
  ed.addEventListener("input", () => { if (!ed.firstChild) ed.append(h("p", {}, h("br"))); touch(); });

  /* --- 도구 막대 --- */
  let pop = null;
  const closePop = () => { pop?.remove(); pop = null; };
  const onDoc = (ev) => {
    if (!ed.isConnected) { document.removeEventListener("mousedown", onDoc); return; }
    if (pop && !pop.contains(ev.target) && !ev.target.closest?.(".wt-has-pop")) closePop();
  };
  document.addEventListener("mousedown", onDoc);
  const noFocus = (ev) => ev.preventDefault();
  const tbtn = (label, title, fn, cls = "") => h("button", { type: "button", class: `wt ${cls}`.trim(), title, "aria-label": title, onmousedown: noFocus, onclick: fn }, label);
  const group = (...kids) => h("span", { class: "wt-group" }, ...kids);
  const popFor = (btn, content) => {
    const wasHere = pop && pop.dataset.for === btn.dataset.id;
    closePop();
    if (wasHere) return;
    pop = h("div", { class: "wt-pop", "data-for": btn.dataset.id, onmousedown: (ev) => { if (!/^(INPUT|SELECT)$/.test(ev.target.tagName)) ev.preventDefault(); } }, content);
    btn.parentElement.append(pop);
  };
  let idN = 0;
  const popBtn = (label, title, build, cls = "") => {
    const btn = tbtn(label, title, () => popFor(btn, build()), `wt-has-pop ${cls}`);
    btn.dataset.id = String(++idN);
    return btn;
  };
  const swatches = (colors, apply, clearLabel) => h("div", { class: "wt-sw" },
    ...colors.map((c) => h("button", { type: "button", class: "sw", style: `background:${c}`, title: c, "aria-label": c, onclick: () => { apply(c); closePop(); } })),
    h("label", { class: "sw-custom" }, "직접 고르기", h("input", { type: "color", value: "#a13a3a", oninput: (ev) => apply(ev.target.value) })),
    h("button", { type: "button", class: "sw-clear", onclick: () => { apply(null); closePop(); } }, clearLabel));

  const toggles = {};
  const tog = (key, label, title, cmd) => { const b = tbtn(label, title, () => exec(cmd), `wt-tog wt-${key}`); toggles[key] = [b, cmd]; return b; };
  function refreshToggles() {
    for (const [b, cmd] of Object.values(toggles)) { let on = false; try { on = document.queryCommandState(cmd); } catch { /* */ } b.classList.toggle("on", on && document.activeElement === ed); }
  }

  const fileInput = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
  let picMode = "stack";
  fileInput.addEventListener("change", () => { const f = [...fileInput.files]; fileInput.value = ""; addImages(f, picMode); });
  const picBtn = popBtn("삽화", "삽화 넣기", () => h("div", { class: "wt-menu" },
    h("button", { type: "button", onclick: () => { picMode = "stack"; closePop(); fileInput.click(); } }, h("b", {}, "일반"), h("small", {}, "큰 사진을 한 장씩 세로로")),
    h("button", { type: "button", onclick: () => { picMode = "slide"; closePop(); fileInput.click(); } }, h("b", {}, "슬라이드"), h("small", {}, "좌우로 넘겨 보는 앨범"))), "wt-wide");

  const blockMenu = popBtn("본문 ▾", "문단 모양", () => h("div", { class: "wt-menu" },
    ...[["본문", "p"], ["소제목", "h3"], ["큰 제목", "h2"], ["인용", "blockquote"]].map(([t, tag]) =>
      h("button", { type: "button", onclick: () => { closePop(); exec("formatBlock", `<${tag}>`); } }, t))), "wt-wide");
  const fontMenu = popBtn("서체 ▾", "서체", () => h("div", { class: "wt-menu" },
    ...FONTS.map(([t, name, gen]) => h("button", { type: "button", style: `font-family:"${name}",${gen}`, onclick: () => { closePop(); exec("fontName", name, true); } }, t)),
    h("button", { type: "button", class: "sw-clear", onclick: () => { closePop(); exec("fontName", "Noto Serif KR", true); } }, "기본 서체로")), "wt-wide");
  const colorBtn = popBtn("A", "글자색", () => swatches(SWATCH_TEXT, (c) => exec("foreColor", c || "#0e0e0e", true), "기본색으로"), "wt-color");
  const bgBtn = popBtn("A", "글 배경색", () => swatches(SWATCH_BG, (c) => exec("hiliteColor", c || "transparent", true), "배경 없애기"), "wt-bg");
  const linkBtn = tbtn("링크", "링크 넣기", () => {
    const u = prompt("링크 주소 (https://…)");
    if (u && safeUrl(u)) exec("createLink", u.trim());
  });

  const toolbar = h("div", { class: "w-toolbar" },
    group(blockMenu, fontMenu),
    group(tog("b", "B", "굵게 (Ctrl+B)", "bold"), tog("i", "I", "기울임 (Ctrl+I)", "italic"), tog("u", "U", "밑줄 (Ctrl+U)", "underline"), tog("s", "S", "취소선", "strikeThrough")),
    group(colorBtn, bgBtn),
    group(tbtn("왼", "왼쪽 정렬", () => exec("justifyLeft", null, true)), tbtn("가운데", "가운데 정렬", () => exec("justifyCenter", null, true)), tbtn("오른", "오른쪽 정렬", () => exec("justifyRight", null, true))),
    group(tbtn("• 목록", "목록", () => exec("insertUnorderedList")), tbtn("1. 목록", "번호 목록", () => exec("insertOrderedList")), tbtn("구분선", "구분선", () => exec("insertHorizontalRule")), linkBtn),
    group(picBtn, fileInput),
    group(tbtn("서식 지우기", "선택한 글의 서식 지우기", () => exec("removeFormat")), tbtn("↶", "되돌리기", () => exec("undo")), tbtn("↷", "다시 하기", () => exec("redo"))),
    status);

  /* --- 상태·임시 저장 --- */
  const fieldEls = [titleInput, catSel, dateInput, tagsInput, summaryInput, srcInput, seriesInput, epInput, sortInput];
  const fieldSnap = () => JSON.stringify(fieldEls.map((el) => el.value));
  const baseFields = fieldSnap();
  const baseHtml = ed.innerHTML;
  const stateEl = h("span", { class: "state" }, "저장된 상태");
  const isDirty = () => fieldSnap() !== baseFields || ed.innerHTML !== baseHtml;
  let draftTimer = 0;
  function touch() {
    const dirty = isDirty();
    stateEl.textContent = dirty ? "● 저장 안 됨" : "저장된 상태";
    stateEl.classList.toggle("dirty", dirty);
    clearTimeout(draftTimer);
    if (dirty) draftTimer = setTimeout(() => store.set({ at: Date.now(), fields: fieldEls.map((el) => el.value), html: serialize() }), 1500);
    return dirty;
  }
  fieldEls.forEach((el) => {
    el.addEventListener("input", () => { syncSeries(); touch(); });
    el.addEventListener("change", () => { syncSeries(); touch(); });
  });
  const warn = (ev) => { if (ed.isConnected && touch()) { ev.preventDefault(); ev.returnValue = ""; } };
  window.addEventListener("beforeunload", warn);
  const cleanup = () => {
    window.removeEventListener("beforeunload", warn);
    document.removeEventListener("selectionchange", onSel);
    document.removeEventListener("mousedown", onDoc);
    clearTimeout(draftTimer);
  };

  const note = h("div", { class: "draft-note" });
  note.hidden = true;
  const dr = store.get();
  if (dr && dr.html != null && dr.html !== serialize()) {
    const when = new Date(dr.at || Date.now());
    note.hidden = false;
    note.append(h("span", {}, `저장하지 않고 닫은 글이 임시 저장되어 있어요. (${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")})`),
      h("button", { type: "button", onclick: () => {
        const f = dr.fields || [];
        fieldEls.forEach((el, i) => { if (f[i] != null) el.value = f[i]; });
        load(dr.html); syncSeries(); note.hidden = true; touch();
      } }, "불러오기"),
      h("button", { type: "button", onclick: () => { store.del(); note.hidden = true; } }, "버리기"));
  }

  /* --- 저장 --- */
  const save = h("button", { class: "btn", type: "button" }, "저장");
  save.addEventListener("click", async () => {
    if (!titleInput.value.trim()) { msg.textContent = "제목을 입력해 주세요."; titleInput.focus(); return; }
    if (busy) { msg.textContent = "사진을 올리는 중이에요. 끝난 뒤 저장해 주세요."; return; }
    const series = seriesBox.hidden ? "" : seriesInput.value.trim();
    if (isSeriesCat(catSel.value) && !series) { msg.textContent = "시리즈 글은 시리즈 이름이 필요해요. (예: 편지)"; seriesInput.focus(); return; }
    const src = srcInput.value.trim();
    if (src && !/^https?:\/\//i.test(src)) { msg.textContent = "원문 주소는 https:// 로 시작해야 해요."; srcInput.focus(); return; }
    const body = serialize();
    if (body.length > 195000) { msg.textContent = "글이 너무 길어요. 두 편으로 나눠 저장해 주세요."; return; }
    if (r.id != null) {
      try {
        const cur = await q("archive:get", { id: r.id });
        if (cur.updated_at && e.updated_at && cur.updated_at !== e.updated_at
          && !confirm("이 문서를 연 뒤에 다른 쪽이 먼저 저장했어요.\n그대로 저장하면 그 수정이 덮어써집니다. 그래도 저장할까요?")) return;
      } catch { /* 확인에 실패하면 그대로 진행 */ }
    }
    const ep = epInput.value.trim() === "" ? null : Number.parseInt(epInput.value, 10);
    runSave(save, msg, {
      id: r.id ?? undefined, section: "writings", title: titleInput.value.trim(), date: dateInput.value.trim(),
      tags: tagsInput.value, category: catSel.value, summary: summaryInput.value, cover: "", fields: "",
      body, data: JSON.stringify({ kind: "writing", series, ep: series && Number.isFinite(ep) ? ep : null, src }),
      visibility: vc.vis(), lockPassword: vc.lock(), sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, "writings", () => { cleanup(); store.del(); });
  });
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  cancel.addEventListener("click", (ev) => {
    if (touch() && !confirm("저장하지 않은 변경이 있어요. 버리고 나갈까요?\n(임시 저장본은 남아 있어서, 다시 열면 불러올 수 있어요.)")) { ev.preventDefault(); return; }
    cleanup();
  });

  const editbar = h("div", { class: "editbar w-editbar" },
    h("span", { class: "editbar-label" }, h("b", {}, "글 쓰기"), r.id != null ? ` · FILE No. ${pad(e.no ?? r.id)}` : " · 새 글"),
    stateEl, save, cancel, removeButton(e, r.id, msg, cleanup), toolbar);

  setRight("entry",
    editbar, msg, note, titleInput,
    h("div", { class: "docset chatset w-docset" },
      h("div", { class: "grid2" }, h("label", {}, "카테고리", catSel), h("label", {}, "날짜", dateInput)),
      seriesBox,
      h("label", {}, "원문 주소 (선택)", srcInput, h("div", { class: "help" }, "다른 사이트에서 가져온 글이면 원문 링크를 적어 주세요. 글 아래와 위에 “원문으로 이동” 단추가 생겨요.")),
      h("div", { class: "grid2" }, h("label", {}, "태그", tagsInput), h("label", {}, "한 줄 소개", summaryInput)),
      vc.node,
      h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "번호는 날짜순으로 자동으로 매겨집니다. 특별히 필요할 때만 쓰세요."))),
    ed);
}
