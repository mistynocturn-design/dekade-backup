// 화면 도구 모음: DOM 만들기, 안전한 주소, 마크다운(축약판), 이미지 주소

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "value" || k === "checked" || k === "disabled") el[k] = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const pad = (n, w = 4) => String(n).padStart(w, "0");

export function safeUrl(u) {
  const s = String(u ?? "").trim();
  if (/^\s*(javascript|data|vbscript):/i.test(s)) return "";
  return /^(https?:\/\/|\/|\.\/|[\w가-힣-]+\/)/.test(s) ? s : "";
}

// 미디어 저장소: GitHub 저장소 dekade-backup 의 media/ 폴더.
// 문서에는 media/trpg/… 처럼 짧게 적고, 앞부분 주소(MEDIA_BASE)는 여기서 한 번만 정한다.
// 저장소나 도메인이 바뀌면 이 두 줄만 고치면 모든 문서가 따라간다.
export const MEDIA_REPO = { owner: "mistynocturn-design", repo: "dekade-backup", branch: "main" };
export const MEDIA_BASE = `https://${MEDIA_REPO.owner}.github.io/${MEDIA_REPO.repo}/`;
export const mediaUrl = (path) => MEDIA_BASE + String(path).split("/").map(encodeURIComponent).join("/");

// 나루 서버에 올라간 미디어(https://media.naru.pub/…) 중 깃헙 media/ 폴더에도 옮겨 둔 것은, 사이트 설정(mediamap)의 대응표를 보고 깃헙 쪽 주소를 쓴다.
// 대응표에는 깃헙에 올라온 것이 확인된 파일만 들어간다. (js/mediasave.js)
import { mapMedia } from "./mediamap.js";
export { setMediaMap, mapMedia } from "./mediamap.js";

// 예전 '이미지 기준 주소' 설정은 더 이상 쓰지 않는다. (옛 사이트에 기대지 않고 media/ 만 쓴다.)
// 설정 화면과 서버가 값을 넘겨 줘도 무시한다.
export function setImageBase() { /* 사용 안 함 */ }
export const getImageBase = () => "";

export function imgUrl(u) {
  const s = safeUrl(u);
  if (!s) return "";
  if (/^https?:\/\//.test(s) || s.startsWith("/")) return mapMedia(s);
  const rel = s.replace(/^\.\//, "");
  // media/… 만 인정한다. 그 밖의 짧은 경로(옛 assets/… 등)는 이미지 없음으로 본다.
  return rel.startsWith("media/") ? mediaUrl(rel) : "";
}

export const tagList = (s) => String(s || "").split(",").map((t) => t.trim()).filter(Boolean);

export function parseFields(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const idx = line.indexOf(":");
    if (idx < 1) continue;
    out.push([line.slice(0, idx).trim(), line.slice(idx + 1).trim()]);
  }
  return out;
}

/* ───────── 안전한 마크다운(축약판) ───────── */
export function inline(text) {
  const frag = document.createDocumentFragment();
  const addText = (s) => {
    s.split("\n").forEach((line, i) => {
      if (i) frag.append(document.createElement("br"));
      if (line) frag.append(document.createTextNode(line));
    });
  };
  const re = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*\n]+)\*/g;
  let last = 0, mt;
  while ((mt = re.exec(text))) {
    if (mt.index > last) addText(text.slice(last, mt.index));
    if (mt[2] !== undefined) {
      const src = imgUrl(mt[2]);
      if (src) frag.append(h("img", { src, alt: mt[1], loading: "lazy" }));
    } else if (mt[4] !== undefined) {
      const href = safeUrl(mt[4]);
      frag.append(href ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, mt[3]) : document.createTextNode(mt[3]));
    } else if (mt[5] !== undefined) frag.append(h("strong", {}, mt[5]));
    else frag.append(h("em", {}, mt[6]));
    last = re.lastIndex;
  }
  if (last < text.length) addText(text.slice(last));
  return frag;
}

export function renderMarkdown(src) {
  const root = h("div", { class: "prose" });
  const lines = String(src || "").replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let mt;
    if ((mt = line.match(/^(#{1,3})\s+(.*)$/))) {
      root.append(h(["h2", "h3", "h4"][mt[1].length - 1], {}, inline(mt[2])));
      i++;
    } else if (/^---+\s*$/.test(line)) {
      root.append(h("hr")); i++;
    } else if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      root.append(h("blockquote", {}, inline(buf.join("\n"))));
    } else if (/^[-*]\s+/.test(line)) {
      const ul = h("ul");
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) ul.append(h("li", {}, inline(lines[i++].replace(/^[-*]\s+/, ""))));
      root.append(ul);
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|---+\s*$|>\s?|[-*]\s+)/.test(lines[i])) buf.push(lines[i++]);
      root.append(h("p", {}, inline(buf.join("\n"))));
    }
  }
  return root;
}

/* 이미지를 크게 보기 */
export function openLightbox(src, alt = "") {
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };
  const box = h("div", { class: "lightbox", role: "dialog", "aria-label": "이미지 크게 보기", onclick: close },
    h("img", { src, alt }));
  document.addEventListener("keydown", onKey);
  document.body.append(box);
}
