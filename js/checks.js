// Pair/Check: 페어틀(Pair template)과 체크리스트(Checklist). 목록, 보기, 편집, 백업 글.
// 저장 형태(entries.data): { kind:"check", author, count, mode:"solo"|"pair", status:"todo"|"done", sheet, images:[주소, ...] }
//  · 카테고리: "Pair template" 이 들어간 이름이면 페어틀, 아니면 체크리스트 (페어틀의 종류는 늘 "pair")
//  · status "todo" = 위시(나중에 같이 할 양식), "done" = 완료(채운 결과)
//  · 본문(body)은 짧은 메모
import { h, imgUrl, safeUrl, renderMarkdown, pad } from "./util.js";
import { buildGalleryEditor } from "./gallery.js";
import { openChatViewer } from "./chat.js";

export const isTpl = (category) => /pair/i.test(String(category || ""));
const handle = (s) => String(s || "").trim().replace(/^@+/, "").slice(0, 40);
const dot = " · ";
// 문항 수 글자: 정확하지 않으면 "40+문항" 처럼 숫자 뒤에 + 를 붙인다.
const countText = (count, approx) => (count != null ? `${count}${approx ? "+" : ""}문항` : "");

export function ckParse(e) {
  let d = {};
  try {
    const p = JSON.parse(e?.data || "");
    if (p && typeof p === "object" && !Array.isArray(p)) d = p;
  } catch { /* 예전 글: 정보 없음 */ }
  const images = Array.isArray(d.images) ? d.images.filter((s) => typeof s === "string" && s) : (e?.cover ? [e.cover] : []);
  return {
    author: handle(d.author),
    count: Number.isFinite(d.count) ? d.count : null,
    approx: d.approx === true,
    mode: d.mode === "solo" ? "solo" : d.mode === "pair" ? "pair" : "",
    status: d.status === "todo" ? "todo" : "done",
    sheet: typeof d.sheet === "string" ? d.sheet : "",
    images,
  };
}

const stamp = (kind, text) => h("span", { class: `ck-stamp ${kind}` }, text);
// 태그: 종류(페어틀 / SOLO / PAIR)와 상태(WISH = 나중에 할 것 / DONE = 완료)
function badges(c, tpl) {
  const out = [];
  if (tpl) out.push(stamp("tpl", "페어틀"));
  else if (c.mode) out.push(stamp(c.mode, c.mode === "solo" ? "SOLO" : "PAIR"));
  out.push(c.status === "todo" ? stamp("todo", "WISH") : stamp("done", "DONE"));
  return out;
}

/* ───────── 목록 ───────── */
const MODES = [["solo", "1인용"], ["pair", "페어용"]];
const STATES = [["done", "완료"], ["todo", "위시"]];
const flt = { mode: "", status: "" };
let panelOpen = false;
let reopen = null;
let outsideBound = false;

// 켜 둔 필터로 걸러 본다. (페어틀은 늘 "페어용"으로 센다)
export function ckApply(rows) {
  return rows.filter((e) => {
    const c = e.ck || {};
    if (flt.status && (c.status || "done") !== flt.status) return false;
    if (flt.mode && c.mode !== flt.mode) return false;
    return true;
  });
}

const FILTER_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7h9M16 7h5M3 17h5M12 17h9"/><circle cx="14" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/></svg>`;

// 한 줄: 왼쪽 "필터" 단추, 오른쪽 정렬(최신순/작성순). 단추를 누르면 아래로 필터 칸이 펼쳐진다.
export function ckFilterBar(rerender, sortNode) {
  reopen = rerender;
  if (!outsideBound) {
    outsideBound = true;
    document.addEventListener("click", (ev) => {
      if (!panelOpen || ev.target.closest?.(".ck-fbar")) return;
      panelOpen = false; reopen?.();
    });
  }
  const labelOf = (list, v) => list.find(([k]) => k === v)?.[1];
  const active = [labelOf(MODES, flt.mode), labelOf(STATES, flt.status)].filter(Boolean);
  const icon = h("span", { class: "ck-ico" });
  icon.innerHTML = FILTER_ICON;
  const btn = h("button", { type: "button", class: "ck-fbtn" + (active.length ? " on" : ""), "aria-expanded": panelOpen ? "true" : "false",
    onclick: () => { panelOpen = !panelOpen; rerender(); } }, "필터", icon);
  const sort = sortNode?.querySelector?.(".sort");
  const bar = h("div", { class: "ck-bar" }, btn,
    active.length ? h("span", { class: "ck-sum" }, active.join(dot)) : "",
    sort ? h("span", { class: "ck-sort" }, sort) : "");

  const col = (title, key, list) => h("div", { class: "ck-col" }, h("h4", {}, title),
    list.map(([v, t]) => h("button", { type: "button", class: "ck-opt" + (flt[key] === v ? " on" : ""), "aria-pressed": flt[key] === v ? "true" : "false",
      onclick: () => { flt[key] = flt[key] === v ? "" : v; rerender(); } }, t, flt[key] === v ? h("span", { class: "x" }, "×") : "")));
  const box = h("div", { class: "ck-fbar" }, bar);
  if (panelOpen) {
    box.append(h("div", { class: "ck-pop" },
      h("div", { class: "ck-cols" }, col("종류", "mode", MODES), col("상태", "status", STATES)),
      active.length ? h("button", { type: "button", class: "ck-clear", onclick: () => { flt.mode = ""; flt.status = ""; rerender(); } }, "모두 지우기") : ""));
  }
  return box;
}

export function ckListBody(rows, { activeId, markFor, section = "checklist" }) {
  return h("ul", { class: "rows ck-rows" }, rows.map((e) => {
    const c = e.ck || {};
    const tpl = isTpl(e.category);
    const sub = [c.author && `@${c.author}`, c.count != null && countText(c.count, c.approx), e.entry_date].filter(Boolean).join(dot);
    return h("li", {}, h("a", { class: "row" + (e.id === activeId ? " active" : "") + (c.status === "todo" ? " ck-todo" : ""), href: `#/s/${section}/${e.id}` },
      h("span", { class: "no" }, `#${pad(e.no, 3)}`),
      h("span", { class: "ttl" }, e.title, markFor(e.visibility), sub ? h("small", {}, sub) : ""),
      h("span", { class: "date ck-badges" }, badges(c, tpl))));
  }));
}

/* ───────── 보기 ───────── */
function sourceButton(url) {
  const href = safeUrl(url);
  if (!/^https?:\/\//i.test(href)) return "";
  let host = "";
  try { host = new URL(href).hostname.replace(/^www\./, ""); } catch { /* 주소 모양이 이상하면 호스트 없이 */ }
  return h("div", { class: "w-src-wrap ck-src" },
    h("a", { class: "w-src", href, target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "w-src-tag" }, "SHEET"),
      h("span", { class: "w-src-txt" }, "원본 시트로 이동", host ? h("small", {}, host) : ""),
      h("span", { class: "w-src-arrow" }, "→")));
}

export function renderCheckViewer(e, { ownerActions, header, setRight }) {
  const c = ckParse(e);
  const tpl = isTpl(e.category);
  const [back, fileno, title, meta] = header(e);
  const who = c.author
    ? (/^\w{1,15}$/.test(c.author)
      ? h("a", { href: `https://x.com/${c.author}`, target: "_blank", rel: "noopener noreferrer" }, `@${c.author}`)
      : h("span", {}, `@${c.author}`))
    : "";
  const info = [who, c.count != null ? h("span", {}, countText(c.count, c.approx)) : ""].filter(Boolean);
  const urls = c.images.map(imgUrl).filter(Boolean);
  const figs = urls.length
    ? h("div", { class: "w-stack ck-figs" }, urls.map((u, i) =>
      h("figure", { class: "w-fig" }, h("img", { src: u, alt: e.title, loading: i < 2 ? "eager" : "lazy", decoding: "async",
        onclick: () => openChatViewer(urls, i) }))))
    : h("div", { class: "empty" }, "등록된 이미지가 없습니다.");
  setRight("entry", back, fileno, title, meta, ownerActions,
    h("div", { class: "ck-info" },
      ...badges(c, tpl),
      info.length ? h("span", { class: "ck-by" }, info.flatMap((n, i) => (i ? [dot, n] : [n]))) : ""),
    c.status === "todo" ? h("p", { class: "ck-note" }, "아직 하지 않은 위시 양식이에요. 같이 하게 되면 채운 결과로 바꿔 주세요.") : "",
    tpl ? "" : sourceButton(c.sheet),
    figs,
    e.body ? renderMarkdown(e.body) : "");
}

/* ───────── 편집 ───────── */
export function renderCheckEditor(ctx) {
  const { e, r, vc, msg, cancelHref, sortInput, cats, defaultCat, upload, toast, q, setRight, runSave, removeButton } = ctx;
  const c = ckParse(e);
  let type = e.category ? (isTpl(e.category) ? "tpl" : "check") : (isTpl(defaultCat) ? "tpl" : "check");
  let mode = c.mode || "pair";
  let status = r.id == null ? "todo" : c.status;
  const catFor = (t) => (cats || []).find((x) => isTpl(x) === (t === "tpl")) || (t === "tpl" ? "Pair template" : "Checklist");

  const dirtyHook = () => refresh();
  const titleInput = h("input", { type: "text", class: "ie ie-title", maxlength: 200, placeholder: "제목", "aria-label": "제목", value: e.title || "", oninput: dirtyHook });
  const dateInput = h("input", { type: "text", maxlength: 32, placeholder: "2026-12-11", "aria-label": "날짜", oninput: dirtyHook,
    value: e.entry_date || (r.id == null ? new Date().toLocaleDateString("sv-SE") : "") });
  const authorInput = h("input", { type: "text", maxlength: 40, placeholder: "트위터 계정 (@ 없이)", "aria-label": "제작자 트위터 계정", value: c.author, oninput: dirtyHook });
  const countInput = h("input", { type: "number", min: "0", max: "9999", placeholder: "문항 수", "aria-label": "문항 수", value: c.count ?? "", oninput: dirtyHook });
  const approxBox = h("input", { type: "checkbox", checked: c.approx, onchange: dirtyHook });
  const sheetInput = h("input", { type: "text", placeholder: "https://docs.google.com/spreadsheets/…", "aria-label": "원본 시트 주소", value: c.sheet, oninput: dirtyHook });
  const memo = h("textarea", { class: "ck-memo", rows: "3", placeholder: "메모 (선택)", oninput: dirtyHook });
  memo.value = e.body || "";

  const radios = (name, items, get, set) => h("div", { class: "radios" }, items.map(([v, t]) =>
    h("label", {}, h("input", { type: "radio", name, value: v, checked: get() === v, onchange: () => { set(v); apply(); dirtyHook(); } }), t)));
  const typeRow = radios("ck-type", [["check", "체크리스트"], ["tpl", "페어틀"]], () => type, (v) => { type = v; });
  const modeRow = radios("ck-mode", [["solo", "1인용"], ["pair", "페어용"]], () => mode, (v) => { mode = v; });
  const statusRow = radios("ck-status", [["todo", "위시 (나중에 같이 할 양식)"], ["done", "완료 (채운 결과)"]], () => status, (v) => { status = v; });

  const modeLabel = h("label", {}, "종류", modeRow);
  const sheetLabel = h("label", {}, "원본 시트 주소", sheetInput);
  const imgTitle = h("h3", { class: "ck-h" }, "");
  const imgHelp = h("p", { class: "ge-hint" }, "");
  function apply() {
    modeLabel.hidden = type === "tpl";
    sheetLabel.hidden = type === "tpl";
    imgTitle.textContent = status === "todo" ? "양식 이미지" : "채운 결과 이미지";
    imgHelp.textContent = status === "todo"
      ? "빈 양식을 올려 두세요. 같이 하고 나면 이 문서를 열어 ‘완료’로 바꾸고, 이미지를 채운 결과로 바꿔 주세요."
      : "채운 결과 이미지를 올려 주세요. 긴 양식은 여러 장으로 나눠 올려도 위에서 아래로 이어서 보입니다.";
  }

  const view = buildGalleryEditor(c.images, { upload, toast, onChange: dirtyHook });
  const snap = () => JSON.stringify([titleInput.value, dateInput.value, authorInput.value, countInput.value, sheetInput.value,
    memo.value, type, mode, status, sortInput.value, approxBox.checked, view.collect()]);
  let saved = "";
  const stateEl = h("span", { class: "state" }, "저장된 상태");
  function refresh() {
    const dirty = saved !== "" && snap() !== saved;
    stateEl.textContent = dirty ? "● 저장 안 됨" : "저장된 상태";
    stateEl.classList.toggle("dirty", dirty);
    return dirty;
  }
  const warn = (ev) => { if (view.node.isConnected && refresh()) { ev.preventDefault(); ev.returnValue = ""; } };
  window.addEventListener("beforeunload", warn);
  sortInput.addEventListener("input", dirtyHook);

  const save = h("button", { class: "btn", type: "button" }, "저장");
  save.addEventListener("click", async () => {
    if (!titleInput.value.trim()) { msg.textContent = "제목을 입력해 주세요."; titleInput.focus(); return; }
    if (view.busy()) { msg.textContent = "이미지를 올리는 중이에요. 끝난 뒤 저장해 주세요."; return; }
    const sheet = type === "tpl" ? "" : sheetInput.value.trim();
    if (sheet && !/^https?:\/\//i.test(sheet)) { msg.textContent = "시트 주소는 https:// 로 시작해야 해요."; sheetInput.focus(); return; }
    if (r.id != null) {
      try {
        const cur = await q("archive:get", { id: r.id });
        if (cur.updated_at && e.updated_at && cur.updated_at !== e.updated_at
          && !confirm("이 문서를 연 뒤에 다른 쪽이 먼저 저장했어요.\n그대로 저장하면 그 수정이 덮어써집니다. 그래도 저장할까요?")) return;
      } catch { /* 확인에 실패하면 그대로 진행 */ }
    }
    const images = view.collect();
    const n = Number.parseInt(countInput.value, 10);
    const data = {
      kind: "check", author: handle(authorInput.value), count: Number.isFinite(n) ? n : null, approx: Number.isFinite(n) && approxBox.checked,
      mode: type === "tpl" ? "pair" : mode, status, sheet, images,
    };
    runSave(save, msg, {
      id: r.id ?? undefined, section: "checklist", title: titleInput.value.trim(), date: dateInput.value.trim(),
      tags: e.tags || "", category: catFor(type), summary: e.summary || "", cover: images[0] || "", fields: e.fields || "",
      body: memo.value, data: JSON.stringify(data), visibility: vc.vis(), lockPassword: vc.lock(),
      sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, "checklist", () => window.removeEventListener("beforeunload", warn));
  });
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  cancel.addEventListener("click", (ev) => {
    if (refresh() && !confirm("저장하지 않은 변경이 있어요. 버리고 나갈까요?")) { ev.preventDefault(); return; }
    window.removeEventListener("beforeunload", warn);
  });

  apply();
  setRight("entry",
    h("div", { class: "editbar" },
      h("span", { class: "editbar-label" }, h("b", {}, "Pair/Check"), r.id != null ? ` · FILE No. ${pad(e.no ?? r.id)}` : " · 새 문서"),
      stateEl, save, cancel, removeButton(e, r.id, msg, () => window.removeEventListener("beforeunload", warn))),
    msg,
    titleInput,
    h("div", { class: "docset chatset ck-set" },
      h("label", {}, "분류", typeRow), modeLabel,
      h("label", {}, "상태", statusRow),
      h("label", {}, "날짜", dateInput),
      h("label", {}, "제작자 트위터 계정", authorInput),
      h("div", { class: "ck-cnt" }, h("label", {}, "문항 수", countInput),
        h("label", { class: "ck-approx" }, approxBox, " 대략적 (숫자 뒤에 + 표시)")),
      sheetLabel, vc.node,
      h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "번호는 날짜순으로 자동으로 매겨집니다. 특별히 필요할 때만 쓰세요."))),
    imgTitle, imgHelp, view.node,
    h("label", { class: "ck-memo-l" }, "메모", memo));
  saved = snap();
}

/* ───────── 백업(읽기용 글) ───────── */
export function ckToMarkdown(r) {
  if (r.section !== "checklist") return "";
  const c = ckParse(r);
  const lines = [
    `상태: ${c.status === "todo" ? "위시 (아직 안 함)" : "완료"}`,
    !isTpl(r.category) && c.mode && `종류: ${c.mode === "solo" ? "1인용" : "페어용"}`,
    c.author && `제작자: @${c.author}`,
    c.count != null && `문항 수: ${c.count}${c.approx ? "+" : ""}`,
    c.sheet && `원본 시트: ${c.sheet}`,
    ...c.images.map((u, i) => `이미지 ${i + 1}: ${u}`),
  ].filter(Boolean);
  return lines.map((l) => `- ${l}`).join("\n");
}
