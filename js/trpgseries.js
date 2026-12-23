// TRPG: 시리즈 목록(왼쪽)과 시리즈 페이지(오른쪽 폴라로이드 카드).
// 시리즈 이름 = 문서의 category. 세션 정보(룰·기간·플레이타임·KPC·PC·링크)는 summary 칸에 JSON 한 줄로 들어 있다. (kp = KPC, pl = PC)
import { h, imgUrl, pad } from "./util.js";

const str = (v, n) => String(v ?? "").slice(0, n);

// 세션 정보 읽기. (예전 글은 summary가 그냥 글이라 note 로 돌려준다.)
export function metaOf(e) {
  let m = {};
  try {
    const p = JSON.parse(e?.summary || "");
    if (p && typeof p === "object" && !Array.isArray(p)) m = p;
  } catch { if (e?.summary) m = { note: str(e.summary, 200) }; }
  return {
    sys: str(m.sys, 40), from: str(m.from, 10) || str(e?.entry_date, 10), to: str(m.to, 10),
    time: str(m.time, 30), kp: str(m.kp, 50), pl: str(m.pl, 100), link: str(m.link, 180), note: str(m.note, 200),
  };
}

// 저장할 summary 문자열 (500자 안에 들어오게 한다)
export function packMeta(m) {
  const o = { sys: str(m.sys, 40), from: str(m.from, 10), to: str(m.to, 10), time: str(m.time, 30), kp: str(m.kp, 50), pl: str(m.pl, 100), link: str(m.link, 180) };
  for (const k of Object.keys(o)) if (!o[k]) delete o[k];
  return JSON.stringify(o);
}

export const periodOf = (m) => (m.from && m.to && m.to !== m.from ? `${m.from} – ${m.to}` : (m.from || ""));
export const seriesOf = (e) => e.category || "미분류";

const ss = {
  get(k) { try { return sessionStorage.getItem(k) || ""; } catch { return ""; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* */ } },
};
const st = { q: "", series: ss.get("dk_trpg_series") };
const isSectionRoute = () => /^#\/?s\/trpg\/?$/.test(location.hash);

/* ───────── 오른쪽: 시리즈 페이지 ───────── */
function sessionCard(e, markFor) {
  const m = metaOf(e);
  const locked = e.visibility === "locked" && !e.cover && !e.summary;
  const url = imgUrl(e.cover);
  const ph = h("div", { class: "ts-ph" + (url ? "" : " none") }, url ? "" : "NO IMAGE");
  if (url) ph.style.backgroundImage = `url('${url.replace(/'/g, "%27")}')`;
  const info = [["PERIOD", periodOf(m)], ["TIME", m.time], ["KPC", m.kp], ["PC", m.pl]].filter(([, v]) => v);
  const go = () => { location.hash = `#/s/trpg/${e.id}`; };
  const card = h("article", { class: "ts-card", tabindex: "-1", onclick: (ev) => { if (!ev.target.closest("a")) go(); } },
    ph,
    h("div", { class: "ts-cap" },
      m.sys ? h("span", { class: "ts-sys" }, m.sys) : "",
      h("h3", {}, h("a", { href: `#/s/trpg/${e.id}` }, e.title), markFor ? markFor(e.visibility) : ""),
      locked || !info.length ? (e.entry_date ? h("p", { class: "ts-date" }, e.entry_date) : "")
        : h("dl", {}, info.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))),
      m.note && !info.length ? h("p", { class: "ts-note" }, m.note) : "",
      /^https?:\/\//.test(m.link) ? h("a", { class: "ts-link", href: m.link, target: "_blank", rel: "noopener noreferrer" }, "세션 링크 바로가기 ↗") : ""));
  return card;
}

function seriesPage(name, sessions, markFor) {
  const sorted = [...sessions].sort((a, b) => (b.entry_date || "").localeCompare(a.entry_date || "") || b.id - a.id);
  return h("div", { class: "ts-page" },
    h("header", { class: "ts-head" },
      h("span", { class: "ts-kick" }, "SERIES"),
      h("h2", {}, name),
      h("span", { class: "ts-count" }, `${sorted.length} session${sorted.length > 1 ? "s" : ""}`)),
    h("div", { class: "ts-grid" }, sorted.map((e) => sessionCard(e, markFor))));
}

function drawRight(list, markFor) {
  if (!isSectionRoute() || !st.series) return;
  const mine = list.filter((e) => seriesOf(e) === st.series);
  if (!mine.length) return;
  const right = document.getElementById("right");
  if (!right) return;
  right.className = "page page-right is-trpgseries";
  right.replaceChildren(seriesPage(st.series, mine, markFor));
  right.scrollTop = 0;
  document.getElementById("spread")?.classList.remove("reading", "trpg-read", "intro");
}

/* ───────── 왼쪽: 시리즈 목록 ───────── */
export function trpgIndex(list, { activeId, markFor, rerender }) {
  const open = activeId ? list.find((e) => e.id === activeId) : null;
  if (open) { st.series = seriesOf(open); ss.set("dk_trpg_series", st.series); }

  const groups = new Map();
  for (const e of list) {
    const k = seriesOf(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const info = [...groups].map(([name, items]) => {
    const dates = items.map((e) => e.entry_date).filter(Boolean).sort();
    return { name, items, first: dates[0] || "", last: dates[dates.length - 1] || "" };
  }).sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
  // 번호는 오래된 시리즈가 앞서도록 매긴다
  const numOf = new Map([...info].sort((a, b) => a.first.localeCompare(b.first) || a.name.localeCompare(b.name)).map((g, i) => [g.name, i + 1]));

  const q = st.q.trim().toLowerCase();
  const shown = info.filter((g) => !q || g.name.toLowerCase().includes(q)
    || g.items.some((e) => [e.title, metaOf(e).sys, metaOf(e).kp, metaOf(e).pl, e.tags].join(" ").toLowerCase().includes(q)));

  const search = h("input", { type: "text", class: "tx-search", placeholder: "search", value: st.q, "aria-label": "시리즈 검색", autocomplete: "off" });
  search.addEventListener("input", () => {
    st.q = search.value;
    const pos = search.selectionStart;
    rerender();
    setTimeout(() => { const s = document.querySelector(".tx-search"); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }, 30);
  });

  const rows = shown.length
    ? h("ul", { class: "rows" }, shown.map((g) => h("li", {}, h("a", {
      class: "row" + (g.name === st.series ? " active" : ""), href: "#/s/trpg",
      onclick: (ev) => {
        ev.preventDefault();
        st.series = g.name; ss.set("dk_trpg_series", g.name);
        if (isSectionRoute()) { rerender(); } else location.hash = "#/s/trpg";
        if (matchMedia("(max-width: 860px)").matches) setTimeout(() => document.getElementById("right")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
      } },
    h("span", { class: "no" }, `#${pad(numOf.get(g.name), 3)}`),
    h("span", { class: "ttl" }, g.name, h("small", {}, `${g.items.length} session${g.items.length > 1 ? "s" : ""}`)),
    h("span", { class: "date" }, g.last ? g.last.slice(0, 7) : "")))))
    : h("div", { class: "empty" }, "조건에 맞는 시리즈가 없습니다.");

  if (isSectionRoute()) setTimeout(() => drawRight(list, markFor), 0);
  return h("div", { class: "tx-index" }, h("div", { class: "tx-tools" }, search), rows);
}
