// World: 세계관 문서 4종 + 메인 페이지(허브). 보기 화면과 수정 화면이 같은 모양이고, 수정할 때는 글자 칸이 그 자리에서 바로 열린다.
// 저장 형태(entries.data):
//  · overview   { kind, notice, sections:[{type:"text"|"facts"|"pair", label, title, lead, body, facts:[{k,v}], blocks:[{t,body}]}] }
//  · chronicle  { kind, lead, tracks:[{key, label, title, desc, items:[{date, title, desc}]}] }  (key: world/dietrich/katia/pair)
//  · archive    { kind, lead, cats:{ locations:[{title, tag, desc}], organizations:[…], beings, science, culture, glossary } }
//  · alternates { kind, lead, cards:[{id, kicker, title, genres, blurb, tags, chars, body}] }          (AU / IF 카드)
// 허브(World 첫 화면)는 사이트 설정 worldhub 에 저장한다.
// 데이터가 비어 있는 예전 문서(01 OVERVIEW 등)는 제목을 보고 종류를 알아내고, 옛 백업 사이트의 문구를 처음 값으로 채운다.
import { h, pad, imgUrl, renderMarkdown } from "./util.js";

const KINDS = ["overview", "chronicle", "archive", "alternates"];
const HUB_ORDER = ["overview", "archive", "chronicle", "alternates"];
const INFO = {
  overview: { n: "01", ko: "세계관 개요", tag: "REFERENCE FILE", sub: "시대, 분위기, 핵심 전제와 이 세계가 작동하는 법칙 등 기본 설정" },
  chronicle: { n: "03", ko: "타임라인", tag: "CHRONOLOGY", sub: "세계의 사건과 두 사람의 생애가 교차하는 시간 기록" },
  archive: { n: "02", ko: "설정 문서", tag: "ARCHIVE FILE", sub: "장소, 조직, 존재, 기술과 문화에 관한 분류 문서" },
  alternates: { n: "04", ko: "또다른 세계들", tag: "ALTERNATE REGISTRY", sub: "본편에서 갈라진 AU와 IF 세계관의 카드 아카이브" },
};
const TRACKS = [
  { key: "world", label: "ERA 00", title: "세계관 타임라인", tab: "세계관", ph: "예문) 현재의 질서가 생기기 전, 오래된 존재와 사건에 관한 기록이 단편적으로 남기 시작한다.",
    desc: "두 사람의 서사와 직접 관련은 없는, 세계관 본연의 타임라인은 이렇게 기록됩니다." },
  { key: "dietrich", label: "DATE UNKNOWN", title: "디트리히의 기록", tab: "디트리히", ph: "예문) 특수군 입대", desc: "디트리히의 타임라인은 이렇게 기록됩니다." },
  { key: "katia", label: "DATE UNKNOWN", title: "카디아의 기록", tab: "카디아", ph: "예문) 정부산하 범죄조직 입사", desc: "카디아의 타임라인은 이렇게 기록됩니다." },
  { key: "pair", label: "ARCHIVE BEGINS", title: "디케이드(페어)의 기록", tab: "페어", ph: "예문) 펍에서의 첫만남", desc: "두 사람이 동시에 연루된 사건은 이렇게 기록됩니다." },
];
const CATS = [
  { key: "locations", en: "LOCATIONS", ko: "장소", desc: "국가, 도시, 거주지, 연구실과 반복해서 등장하는 공간." },
  { key: "organizations", en: "ORGANIZATIONS", ko: "조직과 제도", desc: "소속 기관, 사회 제도, 직업과 권력 관계에 관한 기록." },
  { key: "beings", en: "BEINGS", ko: "존재와 종족", desc: "인간과 인간이 아닌 존재, 수명과 신체적 특징에 관한 기록." },
  { key: "science", en: "SCIENCE", ko: "과학과 기술", desc: "연구 분야, 기술 수준, 의학과 초자연 현상을 설명하는 체계." },
  { key: "culture", en: "CULTURE", ko: "문화와 생활", desc: "언어, 의복, 음식, 관습처럼 이야기의 생활감을 만드는 세부 설정." },
  { key: "glossary", en: "GLOSSARY", ko: "용어 사전", desc: "작품 안에서 반복되는 고유명사와 짧은 정의." },
];
const ARCHIVE_SEED = {
  locations: [
    { title: "", tag: "PRIMARY", desc: "주요 무대 정리 예정" },
    { title: "", tag: "PRIVATE", desc: "두 사람의 생활 공간" },
    { title: "경찰서", tag: "", desc: "디트 직장" },
    { title: "카디 조직명", tag: "", desc: "지금은 퇴사한 카디 조직" },
  ],
  organizations: [
    { title: "정부", tag: "", desc: "통치 행정기관. 필요에 따라 불법 조직을 운영하기도 한다." },
    { title: "사회제도", tag: "", desc: "군 시스템과 통치 시스템 요모조모" },
    { title: "특수군", tag: "", desc: "지금은 거의 남아있지 않음. 그러나 잔여 크리처 처리를 위해 소규모로 운영중" },
  ],
  beings: [
    { title: "인간", tag: "", desc: "호모 사피엔스" },
    { title: "강화인간", tag: "", desc: "크리처의 핵을 주입받은 인간. 평균 이상의 신체능력을 가지며 수명은 인간과 동일하다. (디트리히는 특이케이스)" },
    { title: "크리처", tag: "", desc: "발생원인 불명의 괴생명체들. 다양한 종류가 있다." },
  ],
};
const LEAD = {
  chronicle: "세계의 사건과 두 사람의 시간이 교차하는 기록. 세계관 전체의 타임라인과 두 사람의 사건을 한 연표로 정리해 두는 탭입니다.",
  archive: "설정이 늘어나도 길을 잃지 않도록 분야별로 분류하는 페이지입니다.",
};
const NOTICE = "이 문서는 세계관의 핵심 전제를 빠르게 파악하기 위한 참고 문서입니다. 이야기를 나누며 언제든 고쳐 갑니다.";
const PH = {
  PREMISE: "예문) 오래 살아남은 존재와 살아남은 뒤의 삶을 선택한 인간이, 서로 다른 시간의 감각을 배우며 함께 머무는 세계.",
  known: "세계 안의 인물들이 믿는 통설을 적어요. (옛 사이트: “크리처사태는 강화인간으로 이루어진 특수군에 의해 거의 종결되었으며 …”)",
  truth: "실제 설정을 적어요. (옛 사이트: “크리처를 이용하여 권력을 유지하길 원하는 일부 정부 인사들과, 범죄 등에 활용하여 이득을 보려는 조직들이 다수 남아있으며 …”)",
};

const parse = (e) => {
  try {
    const p = JSON.parse(e?.data || "");
    if (p && typeof p === "object" && !Array.isArray(p)) return p;
  } catch { /* 비어 있는 예전 문서 */ }
  return {};
};

export function worldKind(e) {
  if (e?.section !== "world") return "";
  const k = parse(e).kind;
  if (KINDS.includes(k)) return k;
  const t = String(e.title || "");
  if (/overview|개요/i.test(t)) return "overview";
  if (/chronicle|연표|타임라인/i.test(t)) return "chronicle";
  if (/alternates?\b|또\s?다른/i.test(t)) return "alternates";
  if (/archive|설정\s?문서/i.test(t)) return "archive";
  return "";
}

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === "string" ? v : "");

const normSection = (s) => {
  const type = ["text", "facts", "pair"].includes(s?.type) ? s.type : "text";
  const blocks = arr(s?.blocks).map((b) => ({ t: str(b?.t), body: str(b?.body) }));
  return {
    type, label: str(s?.label), title: str(s?.title), lead: str(s?.lead), body: str(s?.body),
    facts: arr(s?.facts).map((f) => ({ k: str(f?.k), v: str(f?.v) })),
    blocks: type === "pair" && !blocks.length ? [{ t: "알려진 사실", body: "" }, { t: "진실", body: "" }] : blocks,
  };
};
const OVERVIEW_SEED = () => [
  { type: "text", label: "PREMISE", title: "한문장으로 보는 세계" },
  { type: "facts", label: "ERA & TONE", title: "시대와 분위기",
    facts: [{ k: "ERA", v: "현대 기반" }, { k: "TONE", v: "크리처, 일상, 범죄, 액션" }, { k: "SPECIES", v: "인간, 강화인간, 크리처" }] },
  { type: "pair", label: "KNOWN / TRUE", title: "알려진 사실과 실제 진실", lead: "세계 안의 인물이 믿는 통설과 실제 설정을 분리해 적는 자리입니다." },
];

function normalize(kind, d) {
  if (kind === "overview") {
    return { kind, notice: typeof d.notice === "string" ? d.notice : NOTICE, sections: (Array.isArray(d.sections) ? d.sections : OVERVIEW_SEED()).map(normSection) };
  }
  const lead = typeof d.lead === "string" ? d.lead : (LEAD[kind] || "");
  if (kind === "chronicle") {
    return {
      kind, lead,
      tracks: TRACKS.map((t) => {
        const s = arr(d.tracks).find((x) => x?.key === t.key) || {};
        return {
          key: t.key, label: typeof s.label === "string" ? s.label : t.label, title: typeof s.title === "string" ? s.title : t.title,
          desc: typeof s.desc === "string" ? s.desc : t.desc,
          items: arr(s.items).map((i) => ({ date: str(i?.date), title: str(i?.title), desc: str(i?.desc) })),
        };
      }),
    };
  }
  if (kind === "archive") {
    const src = d.cats && typeof d.cats === "object" ? d.cats : ARCHIVE_SEED;
    return { kind, lead, cats: Object.fromEntries(CATS.map((c) => [c.key, arr(src[c.key]).map((i) => ({ title: str(i?.title), tag: str(i?.tag), desc: str(i?.desc) }))])) };
  }
  return {
    kind: "alternates", lead,
    cards: arr(d.cards).map((c) => ({
      id: str(c?.id), kicker: str(c?.kicker), title: str(c?.title), genres: str(c?.genres), blurb: str(c?.blurb), tags: str(c?.tags), chars: str(c?.chars), body: str(c?.body),
    })),
  };
}

const grow = (ta) => { ta.style.height = "auto"; ta.style.height = `${ta.scrollHeight}px`; };
const split = (s) => String(s || "").split(",").map((t) => t.trim()).filter(Boolean);

/* ───────── 문서 만들기: edit 이면 글자 칸이 열린다 ───────── */
function build(kind, data, { edit = false, onChange = () => {} } = {}) {
  const info = INFO[kind];
  const root = h("div", { class: `char world-doc wd-${kind}${edit ? " is-editing" : ""}` });
  let tab = "all";   // 연표: 보고 있는 줄
  let open = -1;     // AU/IF: 열어 본 카드

  // 글자 칸: 보기에서는 글자, 수정에서는 그 자리에서 고치는 칸
  const text = (obj, key, { multi = false, ph = "", cls = "" } = {}) => {
    if (!edit) {
      const v = obj[key];
      return v ? h(multi ? "div" : "span", { class: `${multi ? "wd-pre " : ""}${cls}` }, v) : "";
    }
    const el = h(multi ? "textarea" : "input", { class: `ie ${cls}`, placeholder: ph, ...(multi ? { rows: "1" } : { type: "text" }) });
    el.value = obj[key] || "";
    el.addEventListener("input", () => { obj[key] = el.value; if (multi) grow(el); onChange(); });
    if (multi) { requestAnimationFrame(() => grow(el)); setTimeout(() => grow(el), 120); }
    return el;
  };
  const redraw = () => root.replaceChildren(...draw());
  const swap = (list, i, j) => { [list[i], list[j]] = [list[j], list[i]]; };
  const tools = (list, i, extra) => (edit ? h("span", { class: "wd-tools" },
    h("button", { type: "button", title: "위로", disabled: i === 0, onclick: () => { swap(list, i, i - 1); onChange(); redraw(); } }, "↑"),
    h("button", { type: "button", title: "아래로", disabled: i === list.length - 1, onclick: () => { swap(list, i, i + 1); onChange(); redraw(); } }, "↓"),
    h("button", { type: "button", title: "지우기", class: "del", onclick: () => {
      if (!confirm("이 항목을 지울까요?")) return;
      list.splice(i, 1); extra?.(); onChange(); redraw();
    } }, "×")) : "");
  const addLinks = (...pairs) => (edit ? h("div", { class: "ed-adds" },
    pairs.map(([label, fn]) => h("button", { type: "button", class: "add-link", onclick: () => { fn(); onChange(); redraw(); } }, label))) : "");
  const band = (...kids) => h("div", { class: "wd-bandrow" }, ...kids);

  // 문서 머리: 한글 이름 · 안내 문구 · 표시 · 소개 글
  const head = (leadKey = "lead") => h("div", { class: "wd-head" },
    h("div", { class: "wd-ko" }, h("b", {}, info.ko), h("span", { class: "wd-tagchip" }, info.tag)),
    h("p", { class: "wd-sub" }, info.sub),
    leadKey && (data[leadKey] || edit) ? h("div", { class: "wd-lead" }, text(data, leadKey, { multi: true, ph: "이 문서를 소개하는 글 (선택)" })) : "");

  /* ── 개요 ── */
  const drawOverview = () => {
    const out = [head(null)];
    if (data.notice || edit) {
      out.push(h("div", { class: "wd-notice" }, h("span", { class: "wd-notice-l" }, "REFERENCE FILE"),
        text(data, "notice", { multi: true, ph: "안내 문구" })));
    }
    data.sections.forEach((s, i) => {
      out.push(band(
        h("h3", { class: "char-section-title" },
          h("span", { class: "wd-n" }, `${pad(i + 1, 2)} · `),
          edit ? text(s, "label", { ph: "영문 표시 (PREMISE)", cls: "ie-head" }) : (s.label || "SECTION")),
        tools(data.sections, i)));
      if (s.title || edit) out.push(h("h4", { class: "wd-stitle" }, text(s, "title", { ph: "소제목", cls: "wd-stitle-in" })));
      if (s.lead || edit) out.push(h("p", { class: "char-sub wd-slead" }, text(s, "lead", { multi: true, ph: "소제목 아래 안내 글 (선택)" })));
      if (s.type === "text") {
        out.push(edit ? text(s, "body", { multi: true, ph: s.label === "PREMISE" ? PH.PREMISE : "내용 (마크다운: ## 소제목 · - 목록 · **굵게**)", cls: "wd-edit-body" })
          : (s.body ? renderMarkdown(s.body) : h("p", { class: "wd-empty" }, "아직 내용이 없습니다.")));
      } else if (s.type === "facts") {
        if (s.body || edit) out.push(edit ? text(s, "body", { multi: true, ph: "설명 글 (마크다운, 선택)", cls: "wd-edit-body" }) : renderMarkdown(s.body));
        out.push(h("dl", { class: "wd-facts" }, s.facts.map((f, j) => h("div", { class: "wd-fact wd-item" },
          h("div", { class: "wd-fact-in" }, h("dt", {}, text(f, "k", { ph: "항목 (ERA)" })), h("dd", {}, text(f, "v", { multi: true, ph: "내용" }))),
          tools(s.facts, j)))));
        out.push(addLinks(["+ 정보 줄 추가", () => s.facts.push({ k: "", v: "" })]));
      } else {
        out.push(h("div", { class: "wd-pair" }, s.blocks.map((b, j) => h("div", { class: `wd-block wd-b${j % 2}` },
          h("div", { class: "wd-block-h" }, h("b", {}, text(b, "t", { ph: "이름" })), tools(s.blocks, j)),
          edit ? text(b, "body", { multi: true, ph: j % 2 ? PH.truth : PH.known })
            : (b.body ? h("div", { class: "wd-pre" }, b.body) : h("div", { class: "wd-empty" }, "아직 내용이 없습니다."))))));
        out.push(addLinks(["+ 블록 추가", () => s.blocks.push({ t: "", body: "" })]));
      }
    });
    out.push(addLinks(
      ["+ 글 섹션 추가", () => data.sections.push(normSection({ type: "text" }))],
      ["+ 정보(항목: 값) 섹션 추가", () => data.sections.push(normSection({ type: "facts", facts: [{ k: "", v: "" }] }))],
      ["+ 알려진 것 / 진실 섹션 추가", () => data.sections.push(normSection({ type: "pair" }))]));
    return out;
  };

  /* ── 연표 ── */
  const drawChronicle = () => {
    const shown = tab === "all" ? data.tracks : data.tracks.filter((t) => t.key === tab);
    const tabs = h("div", { class: "char-tabs", role: "tablist" },
      [["all", "전체"], ...TRACKS.map((t) => [t.key, t.tab])].map(([k, l]) =>
        h("button", { type: "button", role: "tab", "aria-selected": tab === k ? "true" : "false", onclick: () => { tab = k; redraw(); } }, l)));
    const out = [head(), tabs];
    for (const t of shown) {
      const ph = TRACKS.find((x) => x.key === t.key)?.ph || "";
      out.push(band(h("h3", { class: "char-section-title" },
        edit ? [text(t, "label", { ph: "표시", cls: "ie-head wd-lab" }), text(t, "title", { ph: "제목", cls: "ie-head" })]
          : [h("span", { class: "wd-lab" }, t.label), " ", t.title])));
      if (t.desc || edit) out.push(h("p", { class: "char-sub" }, text(t, "desc", { multi: true, ph: "이 줄 설명 (선택)" })));
      if (!t.items.length && !edit) out.push(h("p", { class: "wd-empty" }, "아직 기록이 없습니다."));
      out.push(h("div", { class: "char-timeline" }, t.items.map((it, i) =>
        h("div", { class: "char-timeline-item wd-item" },
          h("div", { class: "wd-main" },
            h("time", {}, text(it, "date", { ph: "날짜·시기 (예: 2026-05, 크리처 사태 직후)" })),
            h("h3", {}, text(it, "title", { ph: "제목" })),
            it.desc || edit ? h("p", {}, text(it, "desc", { multi: true, ph: ph || "내용" })) : ""),
          tools(t.items, i)))));
      out.push(addLinks(["+ 기록 추가", () => t.items.push({ date: "", title: "", desc: "" })]));
    }
    return out;
  };

  /* ── 설정 문서 ── */
  const drawArchive = () => {
    const out = [head()];
    CATS.forEach((c, n) => {
      const list = data.cats[c.key];
      out.push(band(h("h3", { class: "char-section-title" }, h("span", { class: "wd-n" }, `${pad(n + 1, 2)} `), `${c.en} · ${c.ko}`)));
      out.push(h("p", { class: "char-sub" }, c.desc));
      if (!list.length && !edit) out.push(h("p", { class: "wd-empty" }, "아직 항목이 없습니다."));
      list.forEach((it, i) => {
        out.push(h("div", { class: "wd-entry wd-item" },
          h("div", { class: "wd-main" },
            h("div", { class: "wd-line" },
              it.title || edit ? h("b", { class: "wd-name" }, text(it, "title", { ph: "항목 이름" })) : "",
              it.tag || edit ? h("span", { class: "wd-tag" }, text(it, "tag", { ph: "태그 (PRIMARY 등)" })) : ""),
            it.desc || edit ? text(it, "desc", { multi: true, ph: "설명" }) : ""),
          tools(list, i)));
      });
      out.push(addLinks(["+ 항목 추가", () => list.push({ title: "", tag: "", desc: "" })]));
    });
    return out;
  };

  /* ── AU / IF 카드 ── */
  const nextId = () => {
    const used = new Set(data.cards.map((c) => c.id));
    let n = data.cards.length + 1;
    while (used.has(`A-${pad(n, 2)}`)) n++;
    return `A-${pad(n, 2)}`;
  };
  const chips = (s, cls) => split(s).map((t) => h("span", { class: cls }, t));
  const drawAlternates = () => {
    if (edit) {
      const out = [head(), h("p", { class: "wd-hint" }, "카드 하나가 AU·IF 하나예요. 쉼표(,)로 여러 개를 적을 수 있고, 보기 화면에서 카드를 누르면 아래 ‘상세 글’이 열립니다.")];
      data.cards.forEach((c, i) => {
        out.push(h("div", { class: "wd-cardedit wd-item" },
          h("div", { class: "wd-main" },
            h("div", { class: "wd-line" }, h("span", { class: "wd-id" }, text(c, "id", { ph: "A-01", cls: "ie-bold" })), text(c, "title", { ph: "제목", cls: "wd-name" })),
            text(c, "kicker", { ph: "분류 문구 (예: AU 세계관 예시)" }),
            text(c, "genres", { ph: "장르 (MODERN, FANTASY)" }),
            text(c, "blurb", { multi: true, ph: "한 줄 소개" }),
            text(c, "tags", { ph: "해시태그 (현대, 판타지)" }),
            text(c, "chars", { ph: "등장인물 (Dietrich Schwartz, Katia Feltroof)" }),
            text(c, "body", { multi: true, ph: "상세 글 (마크다운: ## 소제목 · - 목록 · **굵게**)", cls: "wd-edit-body" })),
          tools(data.cards, i)));
      });
      out.push(addLinks(["+ AU / IF 카드 추가", () => data.cards.push({ id: nextId(), kicker: "", title: "", genres: "", blurb: "", tags: "", chars: "", body: "" })]));
      return out;
    }
    if (open >= 0 && data.cards[open]) {
      const c = data.cards[open];
      return [
        h("button", { type: "button", class: "wd-back", onclick: () => { open = -1; redraw(); } }, "← ALTERNATE REGISTRY"),
        h("div", { class: "wd-id" }, c.id || "—"),
        c.kicker ? h("div", { class: "wd-kicker" }, c.kicker) : "",
        h("h3", { class: "wd-dtitle" }, c.title || "제목 없음"),
        h("div", { class: "wd-chips" }, chips(c.genres, "wd-chip")),
        c.blurb ? h("p", { class: "wd-pre wd-blurb" }, c.blurb) : "",
        c.chars ? h("div", { class: "wd-meta" }, h("b", {}, "등장인물"), split(c.chars).join(" · ")) : "",
        c.tags ? h("div", { class: "wd-tags" }, split(c.tags).map((t) => h("span", {}, `#${t.replace(/^#/, "")}`))) : "",
        c.body ? renderMarkdown(c.body) : h("p", { class: "wd-empty" }, "상세 글이 아직 없습니다."),
      ];
    }
    const out = [head()];
    if (!data.cards.length) { out.push(h("p", { class: "wd-empty" }, "아직 등록된 AU·IF가 없습니다.")); return out; }
    out.push(band(h("h3", { class: "char-section-title" }, h("span", { class: "wd-n" }, "01 "), "UNIVERSES")));
    out.push(h("div", { class: "wd-cards" }, data.cards.map((c, i) =>
      h("button", { type: "button", class: "wd-card", onclick: () => { open = i; redraw(); root.scrollIntoView?.({ block: "start" }); } },
        h("span", { class: "wd-id" }, `UNIVERSE ${c.id || "—"}`),
        h("span", { class: "wd-ctitle" }, c.title || "제목 없음"),
        c.kicker ? h("span", { class: "wd-kicker" }, c.kicker) : "",
        h("span", { class: "wd-chips" }, chips(c.genres, "wd-chip")),
        c.blurb ? h("span", { class: "wd-cblurb" }, c.blurb) : "",
        c.tags ? h("span", { class: "wd-tags" }, split(c.tags).map((t) => h("span", {}, `#${t.replace(/^#/, "")}`))) : "",
        c.chars ? h("span", { class: "wd-cchars" }, split(c.chars).join(" · ")) : "",
        h("span", { class: "wd-open" }, "OPEN →")))));
    return out;
  };

  const draw = () => ({ overview: drawOverview, chronicle: drawChronicle, archive: drawArchive, alternates: drawAlternates })[kind]();
  redraw();
  return root;
}

// 문서 맨 아래: 목록으로 · 다음 문서
function footerNav(e, docs) {
  const list = arr(docs).filter((d) => worldKind({ section: "world", title: d.title, data: "" }) || true).sort((a, b) => (a.no ?? 0) - (b.no ?? 0));
  const i = list.findIndex((d) => d.id === e.id);
  const prev = i > 0 ? list[i - 1] : null;
  const next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
  return h("nav", { class: "wd-foot", "aria-label": "World 문서 이동" },
    h("a", { href: "#/s/world", class: "wd-foot-all" }, "ALL FILES"),
    prev ? h("a", { href: `#/s/world/${prev.id}` }, `← ${prev.title}`) : h("span", {}),
    next ? h("a", { href: `#/s/world/${next.id}` }, `${next.title} →`) : h("span", {}));
}

/* ───────── 보기 ───────── */
export function renderWorldViewer(e, { ownerActions, header, setRight, docs }) {
  const kind = worldKind(e);
  const data = normalize(kind, parse(e));
  const [back, fileno, title, meta] = header(e);
  setRight("entry", back, fileno, title, meta, ownerActions, build(kind, data), footerNav(e, docs));
}

/* ───────── 수정: 보기 화면 그대로, 글자만 바로 고친다 ───────── */
export function renderWorldEditor(ctx) {
  const { e, r, vc, msg, cancelHref, q, setRight, runSave, removeButton } = ctx;
  const kind = worldKind(e);
  const data = normalize(kind, parse(e));
  const titleInput = h("input", { type: "text", class: "ie ie-title", maxlength: 200, placeholder: "제목", "aria-label": "제목", value: e.title || "" });
  const snap = () => JSON.stringify([titleInput.value, data]);
  let saved = "";
  const stateEl = h("span", { class: "state" }, "저장된 상태");
  function refresh() {
    const dirty = saved !== "" && snap() !== saved;
    stateEl.textContent = dirty ? "● 저장 안 됨" : "저장된 상태";
    stateEl.classList.toggle("dirty", dirty);
    return dirty;
  }
  titleInput.addEventListener("input", refresh);
  const doc = build(kind, data, { edit: true, onChange: refresh });
  const warn = (ev) => { if (doc.isConnected && refresh()) { ev.preventDefault(); ev.returnValue = ""; } };
  window.addEventListener("beforeunload", warn);

  const save = h("button", { class: "btn", type: "button" }, "저장");
  save.addEventListener("click", async () => {
    if (!titleInput.value.trim()) { msg.textContent = "제목을 입력해 주세요."; titleInput.focus(); return; }
    if (r.id != null) {
      try {
        const cur = await q("archive:get", { id: r.id });
        if (cur.updated_at && e.updated_at && cur.updated_at !== e.updated_at
          && !confirm("이 문서를 연 뒤에 다른 쪽이 먼저 저장했어요.\n그대로 저장하면 그 수정이 덮어써집니다. 그래도 저장할까요?")) return;
      } catch { /* 확인에 실패하면 그대로 진행 */ }
    }
    runSave(save, msg, {
      id: r.id ?? undefined, section: "world", title: titleInput.value.trim(), date: e.entry_date || "",
      tags: e.tags || "", category: e.category || "", summary: e.summary || "", cover: e.cover || "", fields: e.fields || "",
      body: e.body || "", data: JSON.stringify(data), visibility: vc.vis(), lockPassword: vc.lock(),
      sortOrder: Number.isInteger(e.sort_order) ? e.sort_order : 0,
    }, "world", () => window.removeEventListener("beforeunload", warn));
  });
  const cancel = h("a", { class: "btn ghost", href: cancelHref }, "취소");
  cancel.addEventListener("click", (ev) => {
    if (refresh() && !confirm("저장하지 않은 변경이 있어요. 버리고 나갈까요?")) { ev.preventDefault(); return; }
    window.removeEventListener("beforeunload", warn);
  });

  setRight("entry",
    h("div", { class: "editbar" },
      h("span", { class: "editbar-label" }, h("b", {}, "World"), r.id != null ? ` · FILE No. ${pad(e.no ?? r.id)}` : " · 새 문서"),
      stateEl, save, cancel, removeButton(e, r.id, msg, () => window.removeEventListener("beforeunload", warn))),
    msg,
    titleInput,
    h("div", { class: "docset chatset" }, vc.node),
    doc);
  saved = snap();
}

/* ───────── 메인 페이지(허브): World 를 눌렀을 때 오른쪽에 처음 보이는 화면 ───────── */
export const HUB_DEFAULT = {
  label: "WORLD FILE 00", title: "World Archive", genre: "Creature Apocalypse", catch: "", summary: "",
  img: "", credit: "", subjects: "Dietrich · Katia", status: "EXPANDING",
  cards: Object.fromEntries(KINDS.map((k) => [k, { sub: INFO[k].ko, desc: INFO[k].sub }])),
};
const mergeHub = (s) => {
  const x = s && typeof s === "object" ? s : {};
  const out = { ...HUB_DEFAULT, cards: {} };
  for (const k of ["label", "title", "genre", "catch", "summary", "img", "credit", "subjects", "status"]) if (typeof x[k] === "string") out[k] = x[k];
  for (const k of KINDS) {
    const c = x.cards?.[k] || {};
    out.cards[k] = { sub: typeof c.sub === "string" ? c.sub : HUB_DEFAULT.cards[k].sub, desc: typeof c.desc === "string" ? c.desc : HUB_DEFAULT.cards[k].desc };
  }
  return out;
};

export function buildWorldHub({ docs, hub, owner, save, upload, toast, markFor }) {
  let saved = mergeHub(hub);
  let cfg = JSON.parse(JSON.stringify(saved));
  let edit = false;
  const root = h("div", { class: "char world-hub" });
  const kinds = arr(docs).map((d) => ({ d, kind: worldKind({ section: "world", title: d.title, data: "" }) }));
  const byKind = (k) => kinds.find((x) => x.kind === k)?.d;
  const first = byKind("overview") || arr(docs)[0];

  const field = (key, { multi = false, ph = "", cls = "", obj = cfg } = {}) => {
    if (!edit) { const v = obj[key]; return v ? h(multi ? "p" : "span", { class: cls }, v) : ""; }
    const el = h(multi ? "textarea" : "input", { class: `ie ${cls}`, placeholder: ph, ...(multi ? { rows: "1" } : { type: "text" }) });
    el.value = obj[key] || "";
    el.addEventListener("input", () => { obj[key] = el.value; if (multi) grow(el); });
    if (multi) { requestAnimationFrame(() => grow(el)); setTimeout(() => grow(el), 120); }
    return el;
  };

  const draw = () => {
    const src = imgUrl(cfg.img);
    const file = h("input", { type: "file", accept: "image/*", hidden: true });
    const upBtn = h("button", { class: "btn ghost small", type: "button", onclick: () => file.click() }, src ? "사진 바꾸기" : "사진 올리기");
    file.addEventListener("change", async () => {
      const f = file.files[0]; file.value = "";
      if (!f) return;
      upBtn.disabled = true; upBtn.textContent = "올리는 중…";
      try { const res = await upload(f); cfg.img = res.url; draw(); } catch (err) { toast(err.message || "업로드에 실패했습니다."); upBtn.disabled = false; upBtn.textContent = "사진 올리기"; }
    });
    const msg = h("span", { class: "msg" });
    const saveBtn = h("button", { class: "btn", type: "button" }, "저장");
    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true; msg.textContent = "저장 중…";
      try { await save(JSON.stringify(cfg)); saved = JSON.parse(JSON.stringify(cfg)); edit = false; toast("World 첫 화면을 저장했습니다."); draw(); }
      catch (err) { msg.textContent = err.message || "저장하지 못했습니다."; saveBtn.disabled = false; }
    });
    const bar = owner ? h("div", { class: "wh-bar" }, edit
      ? [saveBtn, h("button", { class: "btn ghost", type: "button", onclick: () => { cfg = JSON.parse(JSON.stringify(saved)); edit = false; draw(); } }, "취소"), msg]
      : h("button", { class: "btn ghost small", type: "button", onclick: () => { edit = true; draw(); } }, "첫 화면 수정")) : "";

    const hero = h("header", { class: "wh-hero" },
      h("div", { class: "wh-text" },
        h("div", { class: "wh-label" }, field("label", { ph: "WORLD FILE 00" })),
        h("h2", { class: "wh-title" }, field("title", { ph: "World Archive", cls: "ie-title" })),
        h("div", { class: "wh-genre" }, field("genre", { ph: "장르" })),
        cfg.catch || edit ? h("blockquote", { class: "wh-catch" }, field("catch", { multi: true, ph: "캐치프레이즈" })) : "",
        cfg.summary || edit ? h("div", { class: "wh-summary" }, field("summary", { multi: true, ph: "요약 설명" })) : "",
        first ? h("a", { class: "btn", href: `#/s/world/${first.id}` }, "OPEN FIRST FILE →") : ""),
      src || edit
        ? h("figure", { class: "wh-fig" },
          cfg.credit || edit ? h("div", { class: "wh-credit" }, field("credit", { ph: "저작권 표기 (예: Commission: ⓒ 작가명)" })) : "",
          src ? h("img", { src, alt: "", loading: "eager" }) : h("div", { class: "wh-ph" }, "사진 없음"),
          h("figcaption", {}, "ARCHIVE IMAGE · 00"),
          edit ? h("div", { class: "wh-up" }, upBtn, file, src ? h("button", { class: "btn ghost small", type: "button", onclick: () => { cfg.img = ""; draw(); } }, "사진 빼기") : "") : "")
        : "");

    const meta = h("dl", { class: "wh-meta" },
      h("div", {}, h("dt", {}, "SUBJECTS"), h("dd", {}, field("subjects", { ph: "Dietrich · Katia" }))),
      h("div", {}, h("dt", {}, "FILES"), h("dd", {}, `${pad(arr(docs).length, 2)} SERIES`)),
      h("div", {}, h("dt", {}, "STATUS"), h("dd", {}, field("status", { ph: "EXPANDING" }))));

    const rows = HUB_ORDER.map((k) => {
      const d = byKind(k);
      if (!d) return "";
      const c = cfg.cards[k];
      const body = [
        h("span", { class: "wh-no" }, INFO[k].n),
        h("span", { class: "wh-card-main" },
          h("span", { class: "wh-card-t" }, d.title, markFor ? markFor(d.visibility) : ""),
          h("b", { class: "wh-card-s" }, field("sub", { obj: c, ph: "부제" })),
          h("span", { class: "wh-card-d" }, field("desc", { obj: c, multi: true, ph: "설명" }))),
        edit ? "" : h("span", { class: "wh-open" }, "OPEN ↗")];
      return edit ? h("div", { class: "wh-card is-edit" }, ...body) : h("a", { class: "wh-card", href: `#/s/world/${d.id}` }, ...body);
    });

    root.replaceChildren(bar, hero, meta,
      h("h3", { class: "char-section-title" }, "INDEX OF RECORDS"),
      h("p", { class: "wh-idx" }, "열람 가능한 문서"),
      h("div", { class: "wh-cards" }, rows),
      rows.every((x) => !x) ? h("p", { class: "wd-empty" }, "열람할 수 있는 문서가 아직 없습니다.") : "");
  };
  draw();
  return root;
}

/* ───────── 백업(읽기용 글) ───────── */
export function worldToMarkdown(r) {
  const kind = worldKind(r);
  if (!kind) return "";
  const d = normalize(kind, parse(r));
  const L = [];
  if (d.lead) L.push(`> ${d.lead.replace(/\n/g, " ")}`);
  if (kind === "overview") {
    if (d.notice) L.push(`> ${d.notice.replace(/\n/g, " ")}`);
    for (const s of d.sections) {
      L.push("", `#### ${s.label ? `${s.label} · ` : ""}${s.title || "(제목 없음)"}`);
      if (s.lead) L.push(`> ${s.lead.replace(/\n/g, " ")}`);
      if (s.body) L.push(s.body.replace(/^(#{1,3}) /gm, "##### "));
      for (const f of s.facts) L.push(`- ${f.k}: ${f.v.replace(/\n/g, " ")}`);
      for (const b of s.blocks) L.push(`- ${b.t}: ${b.body.replace(/\n/g, " ")}`);
    }
  } else if (kind === "chronicle") {
    for (const t of d.tracks) {
      L.push("", `#### ${t.label} · ${t.title}`);
      if (t.desc) L.push(`> ${t.desc.replace(/\n/g, " ")}`);
      for (const i of t.items) L.push(`- ${[i.date, i.title].filter(Boolean).join(" — ")}${i.desc ? `: ${i.desc.replace(/\n/g, " ")}` : ""}`);
    }
  } else if (kind === "archive") {
    for (const c of CATS) {
      L.push("", `#### ${c.en} · ${c.ko}`);
      for (const i of d.cats[c.key]) L.push(`- ${[i.title, i.tag && `[${i.tag}]`].filter(Boolean).join(" ")}${i.desc ? `: ${i.desc.replace(/\n/g, " ")}` : ""}`);
    }
  } else {
    for (const c of d.cards) {
      L.push("", `#### ${c.id} ${c.title}`.trim());
      if (c.kicker) L.push(`- 분류: ${c.kicker}`);
      if (c.genres) L.push(`- 장르: ${c.genres}`);
      if (c.blurb) L.push(`- 소개: ${c.blurb.replace(/\n/g, " ")}`);
      if (c.chars) L.push(`- 등장인물: ${c.chars}`);
      if (c.tags) L.push(`- 해시태그: ${c.tags}`);
      if (c.body) L.push("", c.body.replace(/^(#{1,3}) /gm, "##### "));
    }
  }
  return L.join("\n").trim();
}
