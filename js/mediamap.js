// 나루 서버에 올라간 미디어(https://media.naru.pub/…) 중 깃헙 media/ 폴더에도 옮겨 둔 것은,
// 사이트 설정(mediamap)의 대응표를 보고 깃헙 쪽 주소를 쓴다. 대응표에는 깃헙에 올라온 것이 확인된 파일만 들어간다. (js/mediasave.js)
// 깃헙 media 주소의 앞부분은 util.js 의 MEDIA_BASE 와 같다. (저장소가 바뀌면 둘 다 고친다)
const NARU_MEDIA = "https://media.naru.pub/";
const GH_BASE = "https://mistynocturn-design.github.io/dekade-backup/";
let MEDIA_MAP = {};

export function setMediaMap(cfg) {
  MEDIA_MAP = cfg && typeof cfg === "object" && cfg.map && typeof cfg.map === "object" ? cfg.map : {};
}

export function mapMedia(u) {
  const s = String(u ?? "");
  if (!s.startsWith(NARU_MEDIA)) return s;
  const p = MEDIA_MAP[s.slice(NARU_MEDIA.length)];
  return typeof p === "string" && p.startsWith("media/") ? GH_BASE + p.split("/").map(encodeURIComponent).join("/") : s;
}
