// Gallery: 사진 모음(한 글에 여러 장). 보기 화면, 편집 화면, 비밀번호 글의 자물쇠 썸네일.
// 저장 형태(entries.data): { kind:"gallery", images:[주소, ...] }  · 썸네일(entries.cover)은 맨 앞 사진 주소를 따로 적어 둔다.
import { h, imgUrl } from "./util.js";
import { openChatViewer } from "./chat.js";

const LOCK_SVG = `<svg viewBox="0 0 48 56" width="44" height="52" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M14 24v-7a10 10 0 0 1 20 0v7"/>
  <rect x="7" y="24" width="34" height="26" rx="4"/>
  <circle cx="24" cy="35.5" r="3.2"/><path d="M24 38.7V44"/></svg>`;

export function lockIcon(cls = "") {
  const s = h("span", { class: `lock-ico ${cls}`.trim(), "aria-hidden": "true" });
  s.innerHTML = LOCK_SVG;
  return s;
}

const MD_IMG = /!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g;

// 글에 들어 있는 사진 목록. 예전 글(대표 이미지 + 본문에 넣은 사진)은 대표 이미지를 맨 앞에, 본문 사진을 그 뒤에 이어 붙여 읽는다.
export function galleryImages(entry) {
  try {
    const d = JSON.parse(entry?.data || "");
    if (d && d.kind === "gallery" && Array.isArray(d.images)) return d.images.filter((s) => typeof s === "string" && s);
  } catch { /* 예전 형식 */ }
  const out = [];
  if (entry?.cover) out.push(entry.cover);
  for (const m of String(entry?.body || "").matchAll(MD_IMG)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

// 예전 본문에서 사진 줄만 걷어 낸다 (글은 남긴다).
export const stripBodyImages = (body) =>
  String(body || "").replace(/^[ \t]*!\[[^\]]*\]\([^)]*\)[ \t]*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/* ───────── 보기: 사진을 한 장씩 세로로 쌓는다 ───────── */
export function renderGalleryPhotos(images, title) {
  const urls = images.map(imgUrl).filter(Boolean);
  const box = h("div", { class: "gal-photos" });
  if (!urls.length) { box.append(h("div", { class: "empty" }, "등록된 사진이 없습니다.")); return box; }
  urls.forEach((u, i) => box.append(
    h("figure", { class: "gal-photo" },
      h("img", { src: u, alt: title || "", loading: i < 2 ? "eager" : "lazy", decoding: "async",
        onclick: () => openChatViewer(urls, i) }))));
  return box;
}

/* ───────── 편집: 사진 올리기·순서 바꾸기·빼기 ─────────
   deps: { upload(file) -> 주소, toast(text), onChange() } */
export function buildGalleryEditor(images, deps) {
  let list = [...images];
  let busy = 0;
  let dragFrom = -1;
  const changed = () => deps.onChange?.();

  const root = h("div", { class: "gal-edit" });
  const grid = h("div", { class: "ge-grid" });
  const status = h("div", { class: "msg", "aria-live": "polite" });
  const hint = h("p", { class: "ge-hint" }, "맨 앞 사진이 목록의 썸네일이 됩니다. 사진을 끌어서 순서를 바꾸거나, Ctrl+V로 붙여 넣고, 파일을 이 칸에 끌어다 놓아도 됩니다.");
  const pick = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
  const pickBtn = h("button", { type: "button", class: "btn small", onclick: () => pick.click() }, "사진 올리기");

  function move(from, to) {
    if (from < 0 || to < 0 || to >= list.length || from === to) return;
    const [mv] = list.splice(from, 1);
    list.splice(to, 0, mv);
    draw(); changed();
  }

  function tile(url, i) {
    const src = imgUrl(url);
    const t = h("div", { class: "ge-tile" + (i === 0 ? " first" : ""), draggable: "true", title: "끌어서 순서 바꾸기" },
      src ? h("img", { src, alt: "", draggable: "false", loading: "lazy" }) : h("div", { class: "ge-miss" }, "불러올 수 없음"),
      h("span", { class: "ge-no" }, String(i + 1)),
      i === 0 ? h("span", { class: "ge-cover" }, "썸네일") : "",
      h("div", { class: "ge-tools" },
        h("button", { type: "button", "aria-label": "앞으로", disabled: i === 0, onclick: () => move(i, i - 1) }, "←"),
        h("button", { type: "button", "aria-label": "뒤로", disabled: i === list.length - 1, onclick: () => move(i, i + 1) }, "→"),
        h("button", { type: "button", "aria-label": "사진 빼기", class: "x", onclick: () => { list.splice(i, 1); draw(); changed(); } }, "×")));
    t.addEventListener("dragstart", (ev) => { dragFrom = i; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/x-gal-index", String(i)); t.classList.add("dragging"); });
    t.addEventListener("dragend", () => { dragFrom = -1; t.classList.remove("dragging"); grid.querySelectorAll(".drop-before,.drop-after").forEach((n) => n.classList.remove("drop-before", "drop-after")); });
    const side = (ev) => { const r = t.getBoundingClientRect(); return ev.clientX < r.left + r.width / 2 ? "before" : "after"; };
    t.addEventListener("dragover", (ev) => {
      if (dragFrom < 0 || dragFrom === i) return;
      ev.preventDefault();
      t.classList.toggle("drop-before", side(ev) === "before");
      t.classList.toggle("drop-after", side(ev) === "after");
    });
    t.addEventListener("dragleave", () => t.classList.remove("drop-before", "drop-after"));
    t.addEventListener("drop", (ev) => {
      if (dragFrom < 0) return;
      ev.preventDefault(); ev.stopPropagation();
      const where = side(ev);
      t.classList.remove("drop-before", "drop-after");
      const from = dragFrom; dragFrom = -1;
      let to = where === "before" ? i : i + 1; // 끼워 넣을 자리
      if (from < to) to -= 1;                  // 앞의 사진을 빼면 자리가 하나 당겨진다
      move(from, to);
    });
    return t;
  }

  function draw() {
    grid.replaceChildren(...list.map(tile));
    if (!list.length) grid.append(h("div", { class: "ge-empty" }, "아직 사진이 없습니다. 위의 “사진 올리기”를 눌러 주세요."));
  }

  async function add(files) {
    const imgs = [...files].filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    let ok = 0;
    for (let i = 0; i < imgs.length; i++) {
      status.textContent = `사진 올리는 중… ${i + 1}/${imgs.length}`;
      busy++;
      try { list.push(await deps.upload(imgs[i])); ok++; draw(); changed(); }
      catch (err) { deps.toast?.(err.message || "사진을 올리지 못했습니다."); }
      finally { busy--; }
    }
    status.textContent = ok ? `사진 ${ok}장을 올렸습니다.` : "";
  }

  pick.addEventListener("change", () => { const f = [...pick.files]; pick.value = ""; add(f); });

  // 파일을 이 칸에 끌어다 놓기
  root.addEventListener("dragover", (ev) => { if (dragFrom < 0 && ev.dataTransfer?.types?.includes("Files")) { ev.preventDefault(); root.classList.add("drop"); } });
  root.addEventListener("dragleave", (ev) => { if (!root.contains(ev.relatedTarget)) root.classList.remove("drop"); });
  root.addEventListener("drop", (ev) => {
    root.classList.remove("drop");
    if (dragFrom >= 0 || !ev.dataTransfer?.files?.length) return;
    ev.preventDefault(); add(ev.dataTransfer.files);
  });

  // 붙여 넣기 (이 편집 화면이 떠 있는 동안)
  const onPaste = (ev) => {
    if (!root.isConnected) { document.removeEventListener("paste", onPaste); return; }
    const files = [...(ev.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) { ev.preventDefault(); add(files); }
  };
  document.addEventListener("paste", onPaste);

  root.append(h("div", { class: "ge-bar" }, pickBtn, pick, status), hint, grid);
  draw();

  return {
    node: root,
    collect: () => [...list],
    busy: () => busy > 0,
  };
}
