// 코코포리아 로그(.html) → DKade TRPG 세션 데이터.
// 세션 데이터: { kind:"trpg", v:1, system, room, chars:{이름:{img,color}}, playlist:[{title,url}], msgs:[...] }
// msgs 항목: {t:"say", n, c, ch, x, d?}  {t:"san", n, a, b}  {t:"scene", title, bg, bgm}  {t:"handout", label, img}
const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => {
  if (k[0] === "#") { const n = k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); try { return String.fromCodePoint(n); } catch { return m; } }
  return ENT[k.toLowerCase()] ?? m;
});
const strip = (s) => s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");

const DICE = /^cc(?:\([-+]?\d+\))?<=(\d+)\s+(.+?)\s+\(1D100<=\d+\)\s*(?:보너스, 패널티 주사위\[[-+]?\d+\])?\s*＞\s*([\d, ]+?)\s*＞\s*(\d+)\s*＞\s*(.+)$/;
const SAN = /^\[\s*(.+?)\s*\]\s*SAN\s*:\s*(-?\d+)\s*→\s*(-?\d+)\s*$/;
const HAND = /^Handout 지급:\s*(.+?)\s*$/;

export function parseKokoforia(html) {
  const out = { kind: "trpg", v: 1, system: "", room: "", chars: {}, playlist: [], msgs: [] };
  const re = /<p style="color:\s*(#[0-9a-fA-F]{3,8})\s*;?">([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html))) {
    const spans = [...m[2].matchAll(/<span>([\s\S]*?)<\/span>/g)].map((s) => s[1]);
    if (spans.length < 3) continue;
    const ch = decode(strip(spans[0])).replace(/[\[\]\s]/g, "") || "main";
    const name = decode(strip(spans[1])).trim();
    const text = decode(strip(spans.slice(2).join("<br>"))).replace(/^\s*\n|\n\s*$/g, "").replace(/[ \t]+$/gm, "").trim();
    const color = m[1].toLowerCase();
    const isSys = name.toLowerCase() === "system";
    if (isSys) {
      const s = text.match(SAN);
      if (s) { out.msgs.push({ t: "san", n: s[1], a: +s[2], b: +s[3] }); continue; }
      const hd = text.match(HAND);
      if (hd) { out.msgs.push({ t: "handout", label: hd[1], img: "" }); continue; }
    }
    const x = { t: "say", n: isSys ? "SYSTEM" : name, c: isSys ? "" : color, ch, x: text };
    const d = text.match(DICE);
    if (d) {
      x.d = { skill: d[2], target: +d[1], roll: d[3].replace(/\s+/g, " "), final: +d[4], res: d[5].trim() };
    } else if (/^\d+D\d+\s*\(.*\)\s*＞/i.test(text)) {
      const g = text.match(/^(\S+)\s*\(.*?\)\s*＞\s*(.+)$/);
      if (g) x.d = { skill: g[1], target: 0, roll: g[2], final: 0, res: "" };
    }
    if (!isSys && name && !out.chars[name]) out.chars[name] = { img: "", color };
    out.msgs.push(x);
  }
  out.chars.SYSTEM = out.chars.SYSTEM || { img: "", color: "" };
  return out;
}
