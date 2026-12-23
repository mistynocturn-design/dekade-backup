// 인물(Characters) 메뉴: 보기 화면과, 같은 화면 위에서 바로 고치는 수정 화면.
// 보기와 수정이 같은 코드를 쓰므로 둘의 모양이 어긋나지 않는다.
import { h, imgUrl, openLightbox } from "./util.js";

const STAT_KEYS = ["근력", "민첩", "정신", "건강", "외모", "교육", "체구", "지능"];

/* ───────── 서체 ───────── */
const FONT_OPTIONS = [
  ["paperlogy", "페이퍼로지", '"Paperlogy", "Noto Sans KR", "Malgun Gothic", sans-serif'],
  ["noto-sans", "본고딕 (Noto Sans KR)", '"Noto Sans KR", "Malgun Gothic", sans-serif'],
  ["noto-serif", "본명조 (Noto Serif KR)", '"Noto Serif KR", "Nanum Myeongjo", serif'],
  ["nanum-myeongjo", "나눔명조", '"Nanum Myeongjo", "Noto Serif KR", serif'],
  ["gowun-batang", "고운바탕", '"Gowun Batang", "Noto Serif KR", serif'],
  ["gowun-dodum", "고운돋움", '"Gowun Dodum", "Noto Sans KR", sans-serif'],
  ["typewriter", "타자기 (Special Elite)", '"Special Elite", "Courier New", "Noto Sans KR", monospace'],
  ["plex-mono", "IBM Plex Mono", '"IBM Plex Mono", ui-monospace, "Noto Sans KR", monospace'],
];
const FONT_MAP = Object.fromEntries(FONT_OPTIONS.map(([k, , css]) => [k, css]));
const FONT_DEFAULT = { head: "typewriter", label: "paperlogy", body: "paperlogy" };

function applyFonts(root, fonts) {
  const f = { ...FONT_DEFAULT, ...(fonts || {}) };
  root.style.setProperty("--f-head", FONT_MAP[f.head] || FONT_MAP.typewriter);
  root.style.setProperty("--f-label", FONT_MAP[f.label] || FONT_MAP.paperlogy);
  root.style.setProperty("--f-body", FONT_MAP[f.body] || FONT_MAP.paperlogy);
}

export function parseData(e) {
  try {
    const d = JSON.parse(e?.data || "");
    return d && typeof d === "object" && !Array.isArray(d) ? d : null;
  } catch {
    return null;
  }
}

/* ───────── 공용 조각 ───────── */
const fit = (t) => { t.style.height = "auto"; t.style.height = `${t.scrollHeight}px`; };

// 보기: 글자 그대로 / 수정: 테두리 없는 입력칸 (보기 화면과 같은 자리에서 바로 고친다)
function T(ctx, obj, key, o = {}) {
  if (!ctx.ed) return obj[key] ?? "";
  const common = { class: `ie ${o.cls || ""}`, placeholder: o.ph || "", oninput: (ev) => { obj[key] = ev.target.value; } };
  if (o.multi) {
    const t = h("textarea", { ...common, rows: String(o.rows || 2) });
    t.value = obj[key] ?? "";
    t.addEventListener("input", () => fit(t));
    requestAnimationFrame(() => fit(t));
    return t;
  }
  return h("input", { ...common, type: "text", value: obj[key] ?? "" });
}

const mini = (label, onclick, cls = "", aria = "") =>
  h("button", { type: "button", class: `mini ${cls}`, onclick, "aria-label": aria || label }, label);

/* ── 끌어서 순서 바꾸기 (마우스·손가락 모두) ── */
function startDrag(ev, ctx, items, from, row, { selector, axis }) {
  if (ev.button !== undefined && ev.button !== 0) return;
  ev.preventDefault();
  const parent = row.parentElement;
  const els = [...parent.children].filter((c) => c.matches(selector));
  const sx = ev.clientX, sy = ev.clientY;
  const page = row.closest(".page");
  row.classList.add("dragging");
  let best = -1, after = false;
  const clear = () => els.forEach((el) => el.classList.remove("drop-before", "drop-after"));
  const onMove = (e) => {
    row.style.transform = `translate(${e.clientX - sx}px, ${e.clientY - sy}px)`;
    let bd = Infinity;
    best = -1;
    els.forEach((el, i) => {
      if (el === row) return;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      if (d < bd) { bd = d; best = i; }
    });
    clear();
    if (best >= 0) {
      const r = els[best].getBoundingClientRect();
      after = axis === "x" ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      els[best].classList.add(after ? "drop-after" : "drop-before");
    }
    // 가장자리에서는 화면을 같이 넘긴다
    const top = page ? page.getBoundingClientRect().top : 0;
    const bottom = page ? page.getBoundingClientRect().bottom : window.innerHeight;
    const by = e.clientY < top + 48 ? -16 : e.clientY > bottom - 48 ? 16 : 0;
    if (by) { if (page && page.scrollHeight > page.clientHeight) page.scrollTop += by; else window.scrollBy(0, by); }
  };
  const finish = (apply) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    clear();
    row.classList.remove("dragging");
    row.style.transform = "";
    if (apply && best >= 0) {
      let to = best + (after ? 1 : 0);
      const [it] = items.splice(from, 1);
      if (to > from) to -= 1;
      items.splice(to, 0, it);
    }
    ctx.redraw();
  };
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
}

// 점 여섯 개짜리 작은 손잡이. 자리를 차지하지 않고 줄 바깥 가장자리에 얹힌다.
function grip(ctx, items, i, opts) {
  const el = h("span", { class: "ed-grip", role: "button", tabindex: "0", title: "끌어서 순서 바꾸기",
    "aria-label": "끌어서 순서 바꾸기 (키보드: 위아래 화살표)" });
  el.addEventListener("pointerdown", (ev) => startDrag(ev, ctx, items, i, el.closest(opts.selector), opts));
  el.addEventListener("keydown", (ev) => {
    const j = ev.key === "ArrowUp" || ev.key === "ArrowLeft" ? i - 1 : ev.key === "ArrowDown" || ev.key === "ArrowRight" ? i + 1 : -1;
    if (j < 0 || j >= items.length) return;
    ev.preventDefault();
    [items[i], items[j]] = [items[j], items[i]];
    ctx.redraw();
  });
  return el;
}

// 지우면 바로 사라지고, 잠깐 "되돌리기"를 띄운다.
function removeAt(ctx, items, i) {
  const [gone] = items.splice(i, 1);
  ctx.redraw();
  ctx.deps.undo?.("지웠어요.", () => { items.splice(i, 0, gone); ctx.redraw(); });
}

const delBtn = (ctx, items, i) =>
  h("button", { type: "button", class: "ed-del", title: "지우기", "aria-label": "지우기", onclick: () => removeAt(ctx, items, i) }, "×");

// 목록: 보기에서는 그대로, 수정에서는 줄마다 손잡이(왼쪽 바깥)와 ×(오른쪽 위)를 얹고 끝에 추가 줄을 둔다. (노드의 배열)
function listOf(ctx, items, renderItem, adds) {
  if (!ctx.ed) return items.map((it, i) => renderItem(it, i));
  const opts = { selector: ".ed-wrap", axis: "y" };
  const rows = items.map((it, i) => h("div", { class: "ed-wrap" },
    grip(ctx, items, i, opts),
    h("div", { class: "ed-body" }, renderItem(it, i)),
    delBtn(ctx, items, i)));
  const buttons = h("div", { class: "ed-adds" }, adds.map(([label, blank]) =>
    h("button", { type: "button", class: "add-link", onclick: () => { items.push(blank()); ctx.redraw(); } },
      label.replace(/^\+\s*/, "＋ "))));
  return [...rows, buttons];
}

// 파일 여러 개를 차례로 올리고, 하나 올릴 때마다 onUrl 로 알려 준다.
async function uploadAll(ctx, files, setBusy, onUrl) {
  const list = [...files].filter((f) => f.type.startsWith("image/"));
  if (!list.length) { ctx.deps.toast?.("이미지 파일을 골라 주세요."); return false; }
  let ok = 0;
  try {
    for (let i = 0; i < list.length; i++) {
      setBusy(`올리는 중… ${i + 1}/${list.length}`);
      const r = await ctx.deps.upload(list[i], () => {});
      onUrl(r.url);
      ok++;
    }
  } catch (err) {
    ctx.deps.toast?.(err.message || "업로드에 실패했습니다.");
  } finally {
    setBusy("");
  }
  return ok > 0;
}

// 사진 한 장 자리: 보기에서는 사진(누르면 크게), 수정에서는 눌러서/끌어다 놓아서 바꾸기
function slot(ctx, obj, key, { cls, alt, ph, fallback }) {
  const value = obj[key] || (ctx.ed ? "" : fallback || "");
  const src = imgUrl(value);
  if (!ctx.ed) {
    return src ? h("img", { class: cls, src, alt: alt || "", onclick: () => openLightbox(src, alt) })
      : h("div", { class: `${cls} char-ph` }, ph || "");
  }
  const over = h("span", { class: "ed-over" }, src ? "사진 바꾸기" : "＋ 사진 올리기");
  const input = h("input", { type: "file", accept: "image/*", hidden: true });
  const box = h("div", { class: "slot", tabindex: "0", role: "button", "aria-label": "사진 올리기" },
    src ? h("img", { src, alt: "" }) : h("div", { class: "char-ph" }, ph || ""), over, input);
  const run = async (files) => {
    box.classList.add("busy");
    const done = await uploadAll(ctx, [...files].slice(0, 1), (t) => { if (t) over.textContent = t; },
      (url) => { obj[key] = url; });
    box.classList.remove("busy");
    if (done) ctx.redraw(); else over.textContent = src ? "사진 바꾸기" : "＋ 사진 올리기";
  };
  box.addEventListener("click", (ev) => { if (ev.target === input) return; input.click(); });
  box.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); input.click(); } });
  input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; if (f.length) run(f); });
  box.addEventListener("dragover", (ev) => { ev.preventDefault(); box.classList.add("drag"); });
  box.addEventListener("dragleave", () => box.classList.remove("drag"));
  box.addEventListener("drop", (ev) => { ev.preventDefault(); box.classList.remove("drag"); if (ev.dataTransfer?.files?.length) run(ev.dataTransfer.files); });
  if (src) box.append(mini("×", (ev) => { ev.stopPropagation(); obj[key] = ""; ctx.redraw(); }, "ed-x", "사진 지우기"));
  return box;
}

/* ───────── 프로필 ───────── */
function groupView(g) {
  const title = h("div", { class: "char-section-title" }, g.title || "");
  if (g.style === "keywords") {
    return [title, h("div", { class: "char-keywords" }, (g.keywords || []).map((k) => h("span", {}, k)))];
  }
  return [title, h("dl", { class: "char-info" }, (g.items || []).map((it) =>
    h("div", { class: "info-row" }, h("dt", {}, it.label || ""),
      h("dd", {}, it.value || "", it.note ? h("span", { class: "char-note" + (it.br ? " block" : "") }, it.note) : ""))))];
}

function groupEdit(ctx, g) {
  g.items ||= [];
  const isKw = g.style === "keywords";
  const seg = (label, style) => h("button", { type: "button", class: "seg" + ((isKw ? "keywords" : "list") === style ? " on" : ""),
    onclick: () => { g.style = style; ctx.redraw(); } }, label);
  const head = h("div", { class: "ed-grouphead" },
    h("div", { class: "char-section-title" }, T(ctx, g, "title", { cls: "ie-head", ph: "그룹 제목 (예: PROFILE)" })),
    h("div", { class: "segs" }, seg("항목 목록", "list"), seg("키워드 태그", "keywords")));
  if (isKw) {
    const kw = h("textarea", { class: "ie", rows: "2", placeholder: "백금발, 금안, 왼쪽 눈밑점 (쉼표로 구분)", oninput: (ev) => {
      g.keywords = ev.target.value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      fit(ev.target);
    } });
    kw.value = (g.keywords || []).join(", ");
    requestAnimationFrame(() => fit(kw));
    return h("div", { class: "ed-group" }, head, kw);
  }
  return h("div", { class: "ed-group" }, head,
    h("dl", { class: "char-info" }, listOf(ctx, g.items, (it) => {
      const noteLine = h("div", { class: "note-line" },
        T(ctx, it, "note", { ph: "작은 연한 글씨 (예: Dietrich Schwartz)", cls: "ie-note" }),
        h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!it.br, onchange: (ev) => { it.br = ev.target.checked; } }), "아랫줄에"));
      const dd = h("dd", {}, T(ctx, it, "value", { ph: "내용" }));
      if (it.note || it.br) dd.append(noteLine);
      else {
        const open = h("button", { type: "button", class: "add-note", onclick: () => { open.replaceWith(noteLine); noteLine.querySelector("input").focus(); } }, "＋ 부연");
        dd.append(open);
      }
      return h("div", { class: "info-row" }, h("dt", {}, T(ctx, it, "label", { ph: "항목", cls: "ie-label" })), dd);
    }, [["+ 항목 추가", () => ({ label: "", value: "", note: "", br: false })]])));
}

function galleryView(it) {
  const imgs = (it.images || []).map(imgUrl).filter(Boolean);
  return imgs.length ? h("div", { class: `char-gallery n${Math.min(imgs.length, 4)}` },
    imgs.map((src) => h("img", { src, alt: "", loading: "lazy", onclick: () => openLightbox(src) }))) : "";
}

function galleryEdit(ctx, it) {
  it.images ||= [];
  const chip = h("label", { class: "ed-chip" }, "＋ 사진 추가");
  const input = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
  chip.append(input);
  const run = async (files) => {
    chip.classList.add("busy");
    const done = await uploadAll(ctx, files, (t) => { chip.firstChild.textContent = t || "＋ 사진 추가"; }, (url) => { it.images.push(url); });
    chip.classList.remove("busy");
    if (done) ctx.redraw();
  };
  input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; if (f.length) run(f); });
  const area = h("div", { class: "ed-gallery" });
  area.addEventListener("dragover", (ev) => { if (ev.dataTransfer?.types?.includes("Files")) { ev.preventDefault(); area.classList.add("drag"); } });
  area.addEventListener("dragleave", () => area.classList.remove("drag"));
  area.addEventListener("drop", (ev) => { ev.preventDefault(); area.classList.remove("drag"); if (ev.dataTransfer?.files?.length) run(ev.dataTransfer.files); });
  const opts = { selector: ".thumb", axis: "x" };
  const thumbs = it.images.map((p, i) => h("div", { class: "thumb" },
    h("img", { src: imgUrl(p), alt: "" }),
    grip(ctx, it.images, i, opts),
    h("button", { type: "button", class: "ed-del", title: "사진 지우기", "aria-label": "사진 지우기", onclick: () => removeAt(ctx, it.images, i) }, "×")));
  if (thumbs.length) area.append(h("div", { class: "ed-thumbs" }, thumbs));
  area.append(chip);
  return area;
}

function detailView(it) {
  if (it.type === "section") return h("div", { class: "char-detail-section" }, it.title);
  if (it.type === "text") {
    return h("div", { class: "char-prose" },
      it.title ? h("h4", {}, it.title) : "",
      it.text ? h("div", { class: "char-detail-text" }, it.text) : "", galleryView(it));
  }
  return h("details", { class: "char-detail", open: !!it.open },
    h("summary", {}, it.title),
    h("div", { class: "char-detail-body" },
      it.text ? h("div", { class: "char-detail-text" }, it.text) : "", galleryView(it)));
}

function detailEdit(ctx, it) {
  if (it.type === "section") {
    return h("div", { class: "char-detail-section" }, T(ctx, it, "title", { cls: "ie-head", ph: "구분 제목 (예: OUTFIT)" }));
  }
  if (it.type === "text") {
    return h("div", { class: "char-prose is-card" },
      h("div", { class: "ed-kind" }, "줄글"),
      T(ctx, it, "title", { cls: "ie-bold", ph: "작은 제목 (없어도 돼요)" }),
      T(ctx, it, "text", { multi: true, rows: 3, ph: "내용" }),
      galleryEdit(ctx, it));
  }
  return h("div", { class: "char-detail is-card" },
    h("div", { class: "ed-kind" }, "접는 항목"),
    T(ctx, it, "title", { cls: "ie-bold", ph: "제목 (예: 성격 │ 충직함 / 성실함)" }),
    T(ctx, it, "text", { multi: true, rows: 3, ph: "내용" }),
    galleryEdit(ctx, it),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!it.open, onchange: (ev) => { it.open = ev.target.checked; } }), "처음부터 펼쳐 두기"));
}

function profilePanel(e, d, ctx) {
  const aside = h("aside", { class: "char-portrait-card" },
    slot(ctx, d, "profileImage", { cls: "char-portrait", alt: e.title, ph: (e.title || "?").slice(0, 1), fallback: d.cardImage }),
    h("dl", { class: "char-facts" }, listOf(ctx, d.facts, (f) =>
      h("div", { class: "fact-row" }, h("dt", {}, T(ctx, f, "label", { ph: "Gender", cls: "ie-label" })), h("dd", {}, T(ctx, f, "value", { ph: "Male" }))),
    [["+ 퀵 정보 추가", () => ({ label: "", value: "" })]])));
  const wiki = h("div", { class: "char-wiki" }, ctx.ed
    ? listOf(ctx, d.groups, (g) => groupEdit(ctx, g), [["+ 그룹 추가", () => ({ title: "", style: "list", items: [], keywords: [] })]])
    : d.groups.flatMap(groupView));
  const details = ctx.ed || d.details.length
    ? h("div", { class: "char-details" }, listOf(ctx, d.details, (it) => (ctx.ed ? detailEdit(ctx, it) : detailView(it)), [
      ["+ 접는 항목", () => ({ title: "", text: "", images: [], open: false })],
      ["+ 줄글", () => ({ type: "text", title: "", text: "", images: [] })],
      ["+ 구분 제목", () => ({ type: "section", title: "" })],
    ])) : "";
  return h("section", { class: "char-panel" }, h("div", { class: "char-grid" }, aside, wiki), details);
}

/* ───────── 스테이터스 · 스토리 · 메모 ───────── */
function statusPanel(e, d, ctx) {
  const stats = listOf(ctx, d.stats, (s) => {
    const v = Math.max(0, Math.min(100, Number(s.value) || 0));
    const bar = h("div", { class: "bar" }, h("i", { style: `width:${v}%` }));
    if (!ctx.ed) return h("div", { class: "char-stat" }, h("span", {}, s.label), bar, h("strong", {}, String(v)));
    const num = h("input", { type: "number", min: "0", max: "100", class: "ie num", value: String(v), "aria-label": "수치", oninput: (ev) => {
      s.value = Number(ev.target.value);
      bar.firstChild.style.width = `${Math.max(0, Math.min(100, s.value || 0))}%`;
    } });
    return h("div", { class: "char-stat" }, T(ctx, s, "label", { ph: "근력", cls: "ie-label" }), bar, num);
  }, [["+ 능력치 추가", () => ({ label: "", value: 50 })]]);
  return h("section", { class: "char-panel" }, h("div", { class: "char-status" },
    h("aside", { class: "char-status-card" },
      slot(ctx, d, "cardImage", { cls: "char-status-img", alt: e.title, ph: (e.title || "?").slice(0, 1), fallback: d.profileImage }),
      h("h3", {}, e.title || ""),
      ctx.ed ? T(ctx, d, "role", { ph: "역할 · 직업 (예: police officer)", cls: "ie-center" }) : (d.role ? h("p", {}, d.role) : "")),
    h("div", { class: "char-stat-box" }, h("div", { class: "char-section-title" }, "STATUS"), stats)));
}

function storyPanel(d, ctx) {
  const items = listOf(ctx, d.story, (s) => h("article", { class: "char-timeline-item" },
    ctx.ed ? T(ctx, s, "date", { ph: "시기 (예: START)", cls: "ie-label" }) : (s.date ? h("time", {}, s.date) : ""),
    ctx.ed ? h("h3", {}, T(ctx, s, "title", { ph: "제목", cls: "ie-bold" })) : h("h3", {}, s.title || ""),
    ctx.ed ? T(ctx, s, "text", { multi: true, rows: 4, ph: "내용" }) : (s.text ? h("p", {}, s.text) : "")),
  [["+ 스토리 추가", () => ({ date: "", title: "", text: "" })]]);
  return h("section", { class: "char-panel" }, h("div", { class: "char-timeline" }, items));
}

const auPanel = () => h("section", { class: "char-panel" }, h("p", { class: "empty" }, "No AU profiles yet."));

function memoPanel(d, ctx) {
  if (!ctx.ed && !d.memo.length) return h("section", { class: "char-panel" }, h("p", { class: "empty" }, "No memo yet."));
  return h("section", { class: "char-panel" }, h("div", { class: "char-memos" }, listOf(ctx, d.memo, (m) =>
    h("article", { class: "char-memo" },
      ctx.ed ? T(ctx, m, "date", { ph: "날짜 (예: 2026-12-07)", cls: "ie-label" }) : (m.date ? h("time", {}, m.date) : ""),
      ctx.ed ? T(ctx, m, "text", { multi: true, rows: 2, ph: "내용" }) : h("p", {}, m.text || "")),
  [["+ 메모 추가", () => ({ date: "", text: "" })]])));
}

/* ───────── 조립 ───────── */
function build(e, d, ed, deps) {
  for (const k of ["facts", "groups", "details", "stats", "story", "memo"]) d[k] ||= [];
  d.fonts = { ...FONT_DEFAULT, ...(d.fonts || {}) };
  const ctx = { ed, deps, redraw: null };
  const root = h("div", { class: "char" + (ed ? " is-editing" : "") });
  applyFonts(root, d.fonts);
  let tab = "profile";

  const fontBar = () => {
    const sel = (label, key) => {
      const s = h("select", { "aria-label": `${label} 서체`, onchange: (ev) => { d.fonts[key] = ev.target.value; applyFonts(root, d.fonts); } },
        FONT_OPTIONS.map(([k, name]) => h("option", { value: k }, name)));
      s.value = d.fonts[key];
      return h("label", {}, h("span", {}, label), s);
    };
    return h("div", { class: "fontbar" }, h("b", {}, "서체"), sel("구분 제목", "head"), sel("항목 이름", "label"), sel("본문", "body"));
  };

  const draw = () => {
    const defs = [["profile", "Profile", profilePanel(e, d, ctx)]];
    if (ed || d.stats.length) defs.push(["status", "Status", statusPanel(e, d, ctx)]);
    if (ed || d.story.length) defs.push(["story", "Story", storyPanel(d, ctx)]);
    defs.push(["au", "AU", auPanel()], ["memo", "Memo", memoPanel(d, ctx)]);
    if (!defs.some(([k]) => k === tab)) tab = "profile";
    const buttons = [];
    const activate = (key) => {
      tab = key;
      defs.forEach(([k, , panel], i) => { panel.hidden = k !== key; buttons[i].setAttribute("aria-selected", k === key ? "true" : "false"); });
      if (ed) requestAnimationFrame(() => root.querySelectorAll(".char-panel:not([hidden]) textarea.ie").forEach(fit));
    };
    const nav = h("nav", { class: "char-tabs", role: "tablist", "aria-label": "인물 항목" }, defs.map(([k, label]) => {
      const b = h("button", { type: "button", role: "tab", onclick: () => activate(k) }, label);
      buttons.push(b);
      return b;
    }));
    const sub = ed ? h("p", { class: "char-sub" }, T(ctx, d, "subtitle", { ph: "한마디 (이름 아래에 작게 보여요)" }))
      : (d.subtitle ? h("p", { class: "char-sub" }, d.subtitle) : "");
    root.replaceChildren(ed ? fontBar() : "", sub, nav, ...defs.map(([, , panel]) => panel));
    activate(tab);
  };
  // 다시 그려도 보던 자리를 지킨다
  ctx.redraw = () => {
    const page = root.closest(".page");
    const top = page ? page.scrollTop : 0;
    const winTop = window.scrollY;
    draw();
    if (page) page.scrollTop = top;
    window.scrollTo(0, winTop);
  };
  draw();

  const t = (s) => String(s ?? "").trim();
  const collect = () => ({
    subtitle: t(d.subtitle), role: t(d.role), profileImage: t(d.profileImage), cardImage: t(d.cardImage),
    fonts: { head: d.fonts.head, label: d.fonts.label, body: d.fonts.body },
    facts: d.facts.filter((f) => t(f.label) || t(f.value)).map((f) => ({ label: t(f.label), value: t(f.value) })),
    groups: d.groups.filter((g) => t(g.title) || (g.items || []).length || (g.keywords || []).length).map((g) =>
      g.style === "keywords"
        ? { title: t(g.title), style: "keywords", keywords: (g.keywords || []).map(t).filter(Boolean) }
        : { title: t(g.title), style: "list", items: (g.items || []).filter((it) => t(it.label) || t(it.value))
          .map((it) => ({ label: t(it.label), value: t(it.value), note: t(it.note), br: !!it.br })) }),
    details: d.details.filter((x) => (x.type === "text" ? t(x.title) || t(x.text) || (x.images || []).length : t(x.title))).map((x) => {
      if (x.type === "section") return { type: "section", title: t(x.title) };
      const images = (x.images || []).map(t).filter(Boolean);
      if (x.type === "text") return { type: "text", title: t(x.title), text: String(x.text ?? ""), images };
      return { title: t(x.title), text: String(x.text ?? ""), images, open: !!x.open };
    }),
    stats: d.stats.filter((s) => t(s.label)).map((s) => ({ label: t(s.label), value: Math.max(0, Math.min(100, Number(s.value) || 0)) })),
    story: d.story.filter((s) => t(s.title) || t(s.text)).map((s) => ({ date: t(s.date), title: t(s.title), text: String(s.text ?? "") })),
    memo: d.memo.filter((m) => t(m.text)).map((m) => ({ date: t(m.date), text: String(m.text ?? "") })),
  });
  return { node: root, collect };
}

export function renderCharacter(e, d) {
  return build(e, d, false, {}).node;
}

// 새 인물이면 d0 에 null 을 준다.
export function buildCharacterEditView(e, d0, deps) {
  const d = d0 ? JSON.parse(JSON.stringify(d0)) : {
    subtitle: "", role: "", profileImage: "", cardImage: "", facts: [], details: [], story: [], memo: [],
    stats: STAT_KEYS.map((label) => ({ label, value: 50 })),
    groups: [
      { title: "PROFILE", style: "list", items: [{ label: "이름", value: "", note: "", br: false }] },
      { title: "KEYWORD", style: "keywords", keywords: [] },
    ],
  };
  return build(e, d, true, deps);
}
