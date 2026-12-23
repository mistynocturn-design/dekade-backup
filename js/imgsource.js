// 모든 편집 화면의 '이미지·음악 올리기' 칸에 같은 선택 메뉴를 붙인다.
//   [컴퓨터에서 올리기] [깃헙에서 선택하기] [주소 직접 넣기]
// 화면마다 따로 고치지 않도록, 이미지·음악용 파일 선택(input[type=file])이 열리려는 순간을 가로채서 메뉴를 보여 준다.
// 깃헙·주소로 고른 파일은 '표시용 파일'(upload.js 의 mediaRef)로 바꿔서 원래 화면의 처리 흐름에 그대로 넘기고,
// uploadMedia() 가 그 파일을 올리지 않고 경로만 돌려준다.
import { imageMenu, isPlainNow } from "./ghpicker.js";
import { mediaRef } from "./upload.js";
import { safeUrl } from "./util.js";

const origClick = HTMLInputElement.prototype.click;
const bypass = new WeakSet();

const kindOf = (el) => {
  if (!(el instanceof HTMLInputElement) || el.type !== "file" || el.disabled || el.dataset.plain) return "";
  const a = el.accept || "";
  if (/image/i.test(a)) return "image";
  if (/audio|\.(mp3|m4a|ogg|wav)/i.test(a)) return "audio";
  return "";
};

// 메뉴를 띄울 자리: 방금 누른 곳. 키보드로 눌렀으면 포커스가 있는 요소.
let last = { x: 0, y: 0, at: 0 };
addEventListener("pointerdown", (ev) => { last = { x: ev.clientX, y: ev.clientY, at: Date.now() }; }, true);
function anchor() {
  if (Date.now() - last.at < 2000) { const { x, y } = last; return { getBoundingClientRect: () => ({ left: x, right: x, top: y, bottom: y }) }; }
  const a = document.activeElement;
  if (a && a !== document.body) return a;
  return { getBoundingClientRect: () => ({ left: innerWidth / 2 - 120, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3 }) };
}

// 지금 보는 게시판의 폴더에서 시작한다. (예: #/s/gallery → media/gallery, 음악은 media/music)
function startDir(kind) {
  if (kind === "audio") return "media/music";
  const m = location.hash.match(/^#\/(?:s|new)\/([a-z]+)/);
  return m ? `media/${m[1]}` : "media";
}

const MIME = { mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", flac: "audio/flac", aac: "audio/aac" };
const typeOf = (kind, url) => {
  if (kind !== "audio") return "image/png";
  const m = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(url);
  return (m && MIME[m[1].toLowerCase()]) || "audio/mpeg";
};

function feed(input, kind, urls) {
  const list = urls.map((u) => String(u).trim()).filter(Boolean);
  if (!list.length) return;
  const dt = new DataTransfer();
  list.slice(0, input.multiple ? 50 : 1).forEach((u) => dt.items.add(mediaRef(u, typeOf(kind, u))));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function openMenu(input, kind) {
  const multi = !!input.multiple;
  const what = kind === "audio" ? "음악" : "이미지";
  const ex = kind === "audio" ? "media/music/a.mp3" : "media/trpg/a.webp";
  imageMenu(anchor(), {
    has: false,
    multi,
    kind,
    start: startDir(kind),
    onUpload: () => {
      bypass.add(input);
      try { origClick.call(input); } finally { bypass.delete(input); }
    },
    onPick: (p) => feed(input, kind, Array.isArray(p) ? p : [p]),
    onUrl: () => {
      const v = prompt(`${what} 주소나 경로를 붙여 넣으세요.${multi ? " 여러 개면 쉼표(,)로 나눠 주세요." : ""}\n예) https://…  또는  ${ex}`, "");
      if (v == null) return;
      const urls = v.split(multi ? "," : "\n").map((s) => s.trim()).filter(Boolean);
      if (!urls.length) return;
      if (urls.some((u) => !safeUrl(u))) { alert("주소 형식이 올바르지 않습니다. https:// 로 시작하거나 media/… 처럼 적어 주세요."); return; }
      feed(input, kind, urls);
    },
  });
}

// input.click() 으로 파일 창을 여는 화면들
HTMLInputElement.prototype.click = function click() {
  const kind = kindOf(this);
  if (!kind || isPlainNow() || bypass.has(this)) return origClick.call(this);
  openMenu(this, kind);
};

// <label> 을 눌러 파일 창이 열리는 화면들(브라우저가 직접 input 에 클릭을 보낸다)
document.addEventListener("click", (ev) => {
  const kind = kindOf(ev.target);
  if (!kind || bypass.has(ev.target) || isPlainNow()) return;
  ev.preventDefault();
  ev.stopPropagation();
  openMenu(ev.target, kind);
}, true);
