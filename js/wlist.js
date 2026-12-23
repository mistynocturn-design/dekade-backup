// Writings: 목록(시리즈 묶음)과 열람 화면 조각(이전/다음 이동 막대, 시리즈 표시, 원문 단추).
// writings.js 가 이 파일의 writingRows · writingView 를 다시 내보낸다.
import { h, pad, safeUrl } from "./util.js";
import { wmeta, shortTitle, byEp, epLabel, imgIcon, renderWritingBody } from "./writings.js";

/* ───────── 열람: 이전/다음, 원문 단추 ───────── */
function neighbors(e, list) {
  const mine = wmeta(e);
  const rows = list.map((x) => ({ e: x, m: wmeta(x) }));
  if (mine.series) {
    const seq = rows.filter((r) => r.m.series === mine.series).sort(byEp);
    return { series: true, seq: seq.map((r) => r.e) };
  }
  // 단편: 날짜가 이른 글이 "이전글" (정렬 토글과 무관)
  const seq = rows.filter((r) => !r.m.series).sort((a, b) =>
    (a.e.entry_date || "").localeCompare(b.e.entry_date || "") || a.e.id - b.e.id);
  return { series: false, seq: seq.map((r) => r.e) };
}

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function sourceButton(e, compact) {
  const href = safeUrl(wmeta(e).src);
  if (!href || !/^https?:/i.test(href)) return "";
  const host = hostOf(href);
  if (compact) return h("a", { class: "btn ghost small", href, target: "_blank", rel: "noopener noreferrer" }, "원문으로 이동 ↗");
  return h("div", { class: "w-src-wrap" },
    h("a", { class: "w-src", href, target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "w-src-tag" }, "ORIGINAL"),
      h("span", { class: "w-src-txt" }, "원문으로 이동", host ? h("small", {}, host) : ""),
      h("span", { class: "w-src-arrow", "aria-hidden": "true" }, "↗")));
}

// 열람 화면 조각들: 위쪽 이동 막대, 시리즈 표시, 본문, 원문 단추, 아래쪽 이동 막대
// (위·아래 막대는 똑같은 모양이라 단추 위치가 서로 맞는다)
export function writingView(e, list) {
  const mine = wmeta(e);
  const nb = neighbors(e, list);
  const idx = nb.seq.findIndex((x) => x.id === e.id);
  const prev = idx > 0 ? nb.seq[idx - 1] : null;
  const next = idx >= 0 && idx < nb.seq.length - 1 ? nb.seq[idx + 1] : null;
  const names = nb.series ? ["이전화", "다음화"] : ["이전글", "다음글"];
  const link = (item, label, cls) => item
    ? h("a", { class: `btn ghost ${cls}`, href: `#/s/writings/${item.id}` }, label)
    : h("button", { class: `btn ghost ${cls}`, type: "button", disabled: true }, label);
  const bar = () => h("div", { class: "viewer-nav w-nav" },
    h("a", { class: "btn ghost back", href: "#/s/writings" }, "목록으로"),
    link(prev, `← ${names[0]}`, "w-prev"), link(next, `${names[1]} →`, "w-next"),
    idx >= 0 ? h("span", { class: "count" }, `${idx + 1} / ${nb.seq.length}`) : "");
  const tag = mine.series
    ? h("div", { class: "w-seriestag" }, h("span", {}, mine.series), mine.ep != null ? h("span", { class: "ep" }, `${mine.ep}화`) : "")
    : "";
  return {
    nav: bar(),
    tag,
    top: sourceButton(e, true),
    body: renderWritingBody(e),
    source: sourceButton(e, false),
    navBottom: bar(),
  };
}

/* ───────── 목록 ───────── */
const openSeries = new Set();
const seenActive = new Set();

export function writingRows(shown, { activeId, markFor, rerender }) {
  const rows = shown.map((e) => ({ e, m: wmeta(e) }));
  const groups = new Map();
  const order = [];
  for (const r of rows) {
    if (r.m.series) {
      if (!groups.has(r.m.series)) { groups.set(r.m.series, []); order.push({ group: r.m.series }); }
      groups.get(r.m.series).push(r);
    } else order.push({ single: r });
  }
  const plainRow = (r, sub) => {
    const { e, m } = r;
    return h("a", { class: "row" + (e.id === activeId ? " active" : "") + (sub ? " w-sub" : ""), href: `#/s/writings/${e.id}` },
      h("span", { class: "no" }, sub ? epLabel(m.ep) : `#${pad(e.no, 3)}`),
      h("span", { class: "ttl" }, sub ? shortTitle(e.title, m.series) : e.title, m.img ? imgIcon() : "", markFor(e.visibility),
        e.summary ? h("small", {}, e.summary) : ""),
      h("span", { class: "date" }, e.entry_date || ""));
  };
  const ul = h("ul", { class: "rows w-rows" });
  for (const item of order) {
    if (item.single) { ul.append(h("li", {}, plainRow(item.single, false))); continue; }
    const name = item.group;
    const eps = groups.get(name).slice().sort(byEp);
    if (activeId != null && eps.some((r) => r.e.id === activeId) && !seenActive.has(activeId)) { openSeries.add(name); seenActive.add(activeId); }
    const open = openSeries.has(name);
    const latest = eps.reduce((d, r) => ((r.e.entry_date || "") > d ? r.e.entry_date : d), "");
    const hasImg = eps.some((r) => r.m.img);
    // 시리즈 줄의 번호: 그 시리즈에서 가장 앞선 글의 번호
    const nums = eps.map((r) => r.e.no).filter((n) => Number.isFinite(n));
    const head = h("button", { type: "button", class: "row w-group" + (open ? " open" : ""), "aria-expanded": String(open),
      onclick: () => { if (openSeries.has(name)) openSeries.delete(name); else openSeries.add(name); rerender(); } },
      h("span", { class: "no" }, nums.length ? `#${pad(Math.min(...nums), 3)}` : "", h("i", { class: "w-chev", "aria-hidden": "true" })),
      h("span", { class: "ttl" }, name, hasImg ? imgIcon() : "", h("small", {}, `회차 수: ${eps.length}`)),
      h("span", { class: "date" }, latest));
    const li = h("li", { class: "w-glist" }, head);
    if (open) li.append(h("ul", { class: "w-eps" }, eps.map((r) => h("li", {}, plainRow(r, true)))));
    ul.append(li);
  }
  return ul;
}
