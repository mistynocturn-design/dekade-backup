// 페이퍼로지 서체: 미디어 저장소(dekade-backup)의 media/fonts/paperlogy/ 폴더에서 불러온다.
// (파일: Paperlogy-Regular.ttf · Medium · SemiBold · Bold)
import { MEDIA_BASE } from "./util.js";

const FACES = [[400, "Regular"], [500, "Medium"], [600, "SemiBold"], [700, "Bold"]];
const dir = `${MEDIA_BASE}media/fonts/paperlogy/`;

const css = FACES.map(([w, n]) =>
  `@font-face{font-family:"Paperlogy";src:url("${dir}Paperlogy-${n}.ttf") format("truetype");font-weight:${w};font-style:normal;font-display:swap}`).join("\n");
let el = document.getElementById("dk-fonts");
if (!el) { el = document.createElement("style"); el.id = "dk-fonts"; document.head.append(el); }
el.textContent = css;
