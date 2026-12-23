// TRPG 세션 로그: 어두운 로그 뷰어. (목록·시리즈 페이지는 trpgseries.js)
// 세션 데이터(entries.data): { kind:"trpg", v:1, system, room, chars:{이름:{img,color}}, playlist:[{title,url}], msgs:[...] }
// msgs: {t:"say",n,c,ch,x,d?,av?}  {t:"san",n,a,b}  {t:"scene",title,bg,bgm}  {t:"handout",label,img}  {t:"image",img,cap}  {t:"bgm",bgm}
// say.av: 이 대사에서만 쓰는 스탠딩 이미지(없으면 인물의 기본 이미지).
// scene.bgm: 재생목록 번호 · -1 = 앞 곡을 이어서 · -2 = 음악 없음.  {t:"bgm"} 은 장면과 상관없이 그 자리에서 음악을 바꾸는 표시다.
import { h, imgUrl, pad } from "./util.js";
import { metaOf, periodOf, seriesOf } from "./trpgseries.js";

export { trpgIndex } from "./trpgseries.js";

export function parseTrpg(entry) {
  let d;
  try { d = JSON.parse(entry?.data || ""); } catch { return null; }
  if (!d || d.kind !== "trpg" || !Array.isArray(d.msgs)) return null;
  return {
    kind: "trpg", v: 1,
    system: String(d.system || ""), room: String(d.room || ""),
    chars: d.chars && typeof d.chars === "object" ? d.chars : {},
    playlist: Array.isArray(d.playlist) ? d.playlist.filter((t) => t && typeof t === "object").map((t) => ({ title: String(t.title || ""), url: String(t.url || "") })) : [],
    msgs: d.msgs.filter((m) => m && typeof m === "object"),
  };
}

export const TRPG_DEFAULT = () => ({ kind: "trpg", v: 1, system: "", room: "", chars: { SYSTEM: { img: "", color: "" } }, playlist: [], msgs: [] });

// 백업용 읽기 텍스트
export function trpgToMarkdown(entry) {
  const d = parseTrpg(entry);
  if (!d) return "";
  const m = metaOf(entry);
  const out = [];
  out.push(`- 시리즈: ${seriesOf(entry)}`);
  [["사용 룰", m.sys || d.system], ["기간", periodOf(m)], ["플레이타임", m.time], ["KPC", m.kp], ["PC", m.pl], ["세션 링크", m.link || d.room]]
    .forEach(([k, v]) => { if (v) out.push(`- ${k}: ${v}`); });
  d.playlist.forEach((t, i) => out.push(`- 음악 ${i + 1}: ${t.title} ${t.url}`));
  out.push("");
  let sc = 0;
  for (const x of d.msgs) {
    if (x.t === "scene") { sc++; out.push(`\n**== SCENE ${sc}${x.title ? ` · ${x.title}` : ""} ==**\n`); }
    else if (x.t === "bgm") out.push(`(♪ ${Number.isInteger(x.bgm) && x.bgm >= 0 && d.playlist[x.bgm] ? (d.playlist[x.bgm].title || `Track ${x.bgm + 1}`) : "음악 없음"})`);
    else if (x.t === "handout") out.push(`**[Handout: ${x.label}]** ${x.img || ""}`);
    else if (x.t === "image") out.push(`[이미지] ${x.img || ""} ${x.cap || ""}`);
    else if (x.t === "san") out.push(`(${x.n} SAN ${x.a} → ${x.b})`);
    else out.push(`**${x.n}:** ${String(x.x || "").replace(/\n/g, "  \n")}`);
  }
  return out.join("\n");
}

/* ───────── 색·판정 도우미 ───────── */
// 어두운 바탕에서도 읽히도록 어두운 색은 밝게 끌어올린다.
export function lift(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return "#d9d6cd";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let l = (mx + mn) / 2, s = 0, hu = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hu = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hu *= 60;
  }
  if (l >= 0.67) return `#${m[1]}`;
  l = 0.7; s = Math.min(s, 0.55);
  const f = (k) => { const a = s * Math.min(l, 1 - l); const t = (k + hu / 30) % 12; return l - a * Math.max(-1, Math.min(t - 3, 9 - t, 1)); };
  const x = (v) => Math.round(v * 255).toString(16).padStart(2, "0");
  return `#${x(f(0))}${x(f(8))}${x(f(4))}`;
}

export function resClass(res) {
  const r = String(res || "");
  if (/대단|극단|크리티컬/.test(r)) return "crit";
  if (/대실패|펌블/.test(r)) return "fumble";
  if (/어려운/.test(r)) return "hard";
  if (/실패/.test(r)) return "fail";
  if (/성공/.test(r)) return "ok";
  return "";
}

/* ───────── 이미지 한 장 크게 보기 (갤러리 사진 팝업과 같은 모양) ───────── */
export function openImage(url) {
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };
  const img = h("img", { src: url, alt: "", onclick: (ev) => ev.stopPropagation() });
  const box = h("div", { class: "chat-lb", role: "dialog", "aria-label": "이미지 크게 보기", onclick: close },
    h("button", { type: "button", class: "chat-lb-close", "aria-label": "닫기", onclick: close }, "×"), img);
  document.addEventListener("keydown", onKey);
  document.body.append(box);
}

/* ───────── 뷰어 ───────── */
const store = {
  get(k, d = "") { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
};

// 판정 결과 옆에 붙는 SAN 변화는 같은 사람의 앞 줄 안으로 합친다.
// 각 줄에는 장면 번호(scene)와, 음악이 바뀔 수 있는 자리(장면·음악 전환)의 번호(mark)를 적어 둔다.
function buildItems(data) {
  const items = [];
  let scene = -1, sceneNo = 0, mark = -1;
  for (const m of data.msgs) {
    if (m.t === "san") {
      const last = items[items.length - 1];
      if (last && last.kind === "say" && last.m.n === m.n && !last.san) { last.san = m; continue; }
      items.push({ kind: "san", m, scene, mark });
      continue;
    }
    if (m.t === "scene") { sceneNo++; scene = sceneNo - 1; mark++; items.push({ kind: "scene", m, scene, mark, no: sceneNo }); continue; }
    if (m.t === "bgm") { mark++; items.push({ kind: "bgm", m, scene, mark }); continue; }
    if (m.t === "handout") { items.push({ kind: "handout", m, scene, mark }); continue; }
    if (m.t === "image") { items.push({ kind: "image", m, scene, mark }); continue; }
    items.push({ kind: "say", m, scene, mark });
  }
  return items;
}

// 넓은 화면에서는 오른쪽 면 안이 스크롤되고, 좁은 화면(폰)에서는 페이지 전체가 스크롤된다.
// 어느 쪽이든 맞게 움직이도록 지금 스크롤되는 쪽을 그때그때 찾는다. (null = 페이지 전체)
const innerScroller = () => {
  const r = document.getElementById("right");
  if (!r) return null;
  const oy = getComputedStyle(r).overflowY;
  return (oy === "auto" || oy === "scroll") && r.scrollHeight > r.clientHeight + 2 ? r : null;
};
const scrollTopTo = (y) => (innerScroller() || window).scrollTo({ top: y, behavior: "smooth" });
const scrollToBottom = () => {
  const sc = innerScroller();
  if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" });
  else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
};

export function renderTrpgViewer(entry, data, { owner = false, backHref = "#/s/trpg" } = {}) {
  const items = buildItems(data);
  const scenes = items.filter((i) => i.kind === "scene");
  const marks = items.filter((i) => i.kind === "scene" || i.kind === "bgm"); // 음악이 바뀔 수 있는 자리
  const chars = data.chars || {};
  const names = [...new Set(items.filter((i) => i.kind === "say").map((i) => i.m.n))];
  const chans = [...new Set(items.filter((i) => i.kind === "say").map((i) => i.m.ch || "main"))];

  const root = h("div", { class: "tv" });
  const feed = h("div", { class: "tv-feed" });
  const f = { names: new Set(), chans: new Set(), rolls: true, q: "" };

  /* 한 줄씩 그리기 */
  // over: 이 대사에서만 쓰는 스탠딩 이미지(없으면 인물의 기본 이미지)
  const avatar = (name, over) => {
    const c = chars[name] || {};
    const url = imgUrl(over) || imgUrl(c.img);
    const a = h("div", { class: "tv-av" + (url ? "" : " ph") });
    if (url) a.style.backgroundImage = `url('${url.replace(/'/g, "%27")}')`; else a.textContent = (name || "?").slice(0, 1);
    return a;
  };
  function sanLine(m) {
    const down = m.b < m.a;
    return [h("span", { class: "tv-san-k" }, "SAN"), h("span", {}, `${m.a} → `), h("span", { class: down ? "dn" : "up" }, String(m.b))];
  }
  const nodeFor = (it) => {
    const m = it.m;
    if (it.kind === "scene") {
      return h("div", { class: "tv-scene" }, h("span", { class: "tv-scene-no" }, `SCENE ${pad(it.no, 2)}`), m.title ? h("b", {}, m.title) : "");
    }
    if (it.kind === "bgm") {
      const pls = data.playlist;
      const name = Number.isInteger(m.bgm) && m.bgm >= 0 && pls[m.bgm] ? (pls[m.bgm].title || `Track ${m.bgm + 1}`) : "음악 없음";
      return h("div", { class: "tv-bgmmark", style: "text-align:center;font-size:.72rem;letter-spacing:.08em;opacity:.55;padding:.55rem 0" }, `♪ ${name}`);
    }
    if (it.kind === "image") {
      const url = imgUrl(m.img);
      if (!url) return h("div", { class: "tv-image" }, h("figcaption", {}, "(이미지가 아직 없습니다)"));
      return h("figure", { class: "tv-image" },
        h("img", { src: url, alt: m.cap || "", loading: "lazy", onclick: () => openImage(url) }),
        m.cap ? h("figcaption", {}, m.cap) : "");
    }
    if (it.kind === "handout") {
      const url = imgUrl(m.img);
      return h("div", { class: "tv-handout" }, h("button", { type: "button", class: "tv-hbtn", title: url ? "눌러서 크게 보기" : "아직 이미지가 없습니다",
        onclick: () => url && openImage(url) }, `Handout: ${m.label}`));
    }
    if (it.kind === "san") return h("div", { class: "tv-san solo" }, sanLine(m));
    const sys = m.n === "SYSTEM";
    const col = sys ? "" : lift(chars[m.n]?.color || m.c);
    const ch = m.ch || "main";
    const bub = h("div", { class: "tv-bub" });
    if (m.d) {
      const d = m.d;
      bub.classList.add("roll");
      const head = d.target
        ? h("div", { class: "tv-roll" }, h("span", { class: "tv-skill" }, d.skill), h("span", {}, `목표 ${d.target}`), h("span", {}, `주사위 ${d.final}`))
        : h("div", { class: "tv-roll" }, h("span", { class: "tv-skill" }, d.skill), h("span", {}, `→ ${d.roll}`));
      bub.append(head);
      if (d.res) bub.append(h("span", { class: `tv-stamp ${resClass(d.res)}` }, d.res));
    } else it.textEl = bub.appendChild(h("div", { class: "tv-text" }, m.x));
    if (it.san) bub.append(h("div", { class: "tv-san" }, sanLine(it.san)));
    const body = h("div", { class: "tv-body" },
      h("div", { class: "tv-name", style: col ? `color:${col}` : "" }, m.n, h("em", { "data-ch": ch }, ch)), bub);
    return h("div", { class: "tv-msg" + (sys ? " sys" : ""), "data-ch": ch }, avatar(m.n, m.av), body);
  };
  items.forEach((it) => { it.el = h("div", { class: "tv-item" }); it.el.append(nodeFor(it)); feed.append(it.el); });
  if (!items.length) feed.append(h("div", { class: "tv-empty" }, "아직 기록이 없습니다."));

  /* 위치와 BGM */
  const pl = data.playlist;
  const audio = new Audio();
  audio.loop = true; audio.preload = "none";
  audio.volume = Math.min(1, Math.max(0, Number(store.get("dk_trpg_vol", "0.5")) || 0));
  let mode = store.get("dk_trpg_bgmmode", "scene") === "free" ? "free" : "scene";
  let enabled = false, curTrack = -1, freePick = pl.length ? 0 : -1, curMark = -1;
  let needGesture = false; // 폰 브라우저가 스크롤 중 자동 재생을 막았을 때, 다음에 화면을 한 번 건드리면 이어서 재생한다

  // 지금 위치(markIdx 번째 표시)까지 이어진 곡. 장면과 음악 전환 표시를 같이 본다.
  const trackFor = (markIdx) => {
    let t = -2;
    for (let i = 0; i <= markIdx && i < marks.length; i++) {
      const b = Number.isInteger(marks[i].m.bgm) ? marks[i].m.bgm : -1;
      if (b !== -1) t = b;
    }
    return t;
  };
  const trackName = h("span", { class: "tv-track" }, "—");

  // 머리말 아래의 넓은 음악 단추: 폰에서 한 번 눌러 켜고 끌 수 있다. (폰 브라우저는 소리를 직접 누른 뒤에만 허용한다)
  const bgmBar = pl.length
    ? h("button", { type: "button", class: "tv-bgmbar", style: "display:block;width:100%;margin:0;padding:.8rem 1.2rem;border:0;border-radius:0;background:rgba(255,255,255,.06);color:#d9d6cd;font:inherit;font-size:.84rem;letter-spacing:.03em;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" })
    : null;
  function paintBar() {
    if (!bgmBar) return;
    const playing = enabled && !audio.paused;
    bgmBar.textContent = !enabled ? "♪  이 세션의 음악 켜기  ·  눌러서 재생"
      : needGesture ? "♪  화면을 한 번 누르면 음악이 이어져요"
        : playing ? `♪  ${trackName.textContent}  ·  눌러서 끄기`
          : curTrack < 0 ? "♪  이 부분은 음악이 없어요  ·  눌러서 끄기"
            : "♪  불러오는 중…";
  }
  // 잠금 화면·알림창의 재생 단추(폰)
  function mediaInfo() {
    if (!("mediaSession" in navigator)) return;
    try { navigator.mediaSession.metadata = new MediaMetadata({ title: trackName.textContent === "—" ? entry.title : trackName.textContent, artist: entry.title }); } catch { /* 지원 안 함 */ }
  }

  function tryPlay() {
    let p;
    try { p = audio.play(); } catch { needGesture = true; paintBar(); return; }
    if (p && p.then) p.then(() => { needGesture = false; paintBar(); }).catch((err) => { if (err?.name !== "AbortError") { needGesture = true; paintBar(); } });
  }
  function setTrack(i) {
    if (i === curTrack) { if (enabled && audio.paused && i >= 0) tryPlay(); return; }
    curTrack = i;
    if (i < 0 || !pl[i]) { audio.pause(); trackName.textContent = "—"; paintBar(); return; }
    audio.src = imgUrl(pl[i].url) || pl[i].url; // 새 곡은 처음부터 시작한다 (폰에서 currentTime 을 건드리면 오류가 나서 쓰지 않는다)
    trackName.textContent = pl[i].title || `Track ${i + 1}`;
    mediaInfo();
    if (mode === "free") pick.value = String(i);
    if (enabled) tryPlay();
    paintBar();
  }
  function applyBgm() {
    if (mode === "scene") setTrack(trackFor(curMark));
    else if (enabled && curTrack < 0 && freePick >= 0) setTrack(freePick);
  }
  // 막혔던 재생은 다음 터치·클릭 때 이어서 한다.
  const resume = () => {
    if (!root.isConnected) return;
    if (enabled && needGesture && audio.paused && curTrack >= 0) tryPlay();
  };
  for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, resume, true);

  const playBtn = h("button", { type: "button", class: "tv-pbtn", "aria-label": "재생·정지" });
  const vol = h("input", { type: "range", class: "tv-vol", min: "0", max: "1", step: "0.02", value: String(audio.volume), "aria-label": "볼륨" });
  vol.addEventListener("input", () => { audio.volume = Number(vol.value); store.set("dk_trpg_vol", vol.value); });
  const modeBtn = (key, label) => h("button", { type: "button", class: "tv-mode" + (mode === key ? " on" : ""), onclick: () => {
    mode = key; store.set("dk_trpg_bgmmode", key); syncMode(); applyBgm();
  } }, label);
  const modeScene = modeBtn("scene", "장면별"), modeFree = modeBtn("free", "자유");
  const pick = h("select", { class: "tv-pick", "aria-label": "곡 고르기" }, pl.map((t, i) => h("option", { value: String(i) }, t.title || `Track ${i + 1}`)));
  pick.addEventListener("change", () => { freePick = Number(pick.value); setTrack(freePick); });
  const bgmBtn = h("button", { type: "button", class: "tv-tbtn tv-bgmbtn", title: "장면 음악" }, "♪ 음악");
  function syncMode() {
    modeScene.classList.toggle("on", mode === "scene");
    modeFree.classList.toggle("on", mode === "free");
    pick.hidden = mode !== "free" || !pl.length;
    if (mode === "free" && curTrack >= 0) pick.value = String(curTrack);
  }
  function syncPlay() {
    const on = enabled && !audio.paused;
    playBtn.classList.toggle("playing", on); playBtn.setAttribute("aria-pressed", String(enabled));
    bgmBtn.classList.toggle("on", on);
    paintBar();
  }
  audio.addEventListener("play", syncPlay); audio.addEventListener("pause", syncPlay);
  audio.addEventListener("playing", syncPlay); audio.addEventListener("waiting", paintBar);
  playBtn.addEventListener("click", () => {
    if (!pl.length) return;
    if (enabled) { enabled = false; needGesture = false; audio.pause(); syncPlay(); return; }
    enabled = true;
    if (mode === "free") { const t = curTrack >= 0 ? curTrack : freePick; curTrack = -9; setTrack(t); }
    else { updateMark(); const t = trackFor(curMark); curTrack = -9; setTrack(t); }
    syncPlay();
  });
  bgmBar?.addEventListener("click", () => playBtn.click());
  if ("mediaSession" in navigator && pl.length) {
    const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch { /* 지원 안 함 */ } };
    set("play", () => { if (!enabled) playBtn.click(); else tryPlay(); });
    set("pause", () => { if (enabled) playBtn.click(); });
  }
  paintBar();
  // 음악 조절판: 위 도구줄의 ♪ 단추를 누르면 펼쳐진다 (본문 위를 가리는 막대는 없다)
  const bgmPanel = h("div", { class: "tv-pop tv-bgmpop" },
    h("div", { class: "tv-bgm-row" }, playBtn, trackName),
    h("div", { class: "tv-modes" }, modeScene, modeFree), pick, vol);
  syncMode();

  /* 도구줄 */
  const closePops = () => root.querySelectorAll(".tv-pop").forEach((p) => { p.hidden = true; });
  const pop = (btn, panel) => {
    const wrap = h("div", { class: "tv-pw" }, btn, panel);
    panel.hidden = true;
    btn.addEventListener("click", (ev) => { ev.stopPropagation(); const open = panel.hidden; closePops(); panel.hidden = !open; });
    panel.addEventListener("click", (ev) => ev.stopPropagation());
    return wrap;
  };
  const onDoc = () => { if (!root.isConnected) { document.removeEventListener("click", onDoc); return; } closePops(); };
  document.addEventListener("click", onDoc);

  // 도구줄이 화면 위에 붙어 다니면 그 높이만큼 비켜서 센다.
  const stuckH = () => (/sticky|fixed/.test(getComputedStyle(tools).position) ? tools.offsetHeight : 0);
  const goScene = (i) => {
    const el = scenes[i]?.el;
    if (!el) return;
    if (replay.on) exitReplay(true);
    const sc = innerScroller();
    if (sc) sc.scrollTo({ top: el.offsetTop - tools.offsetHeight - 6, behavior: "smooth" });
    else window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - stuckH() - 6, behavior: "smooth" });
    closePops();
  };
  const sceneMenu = h("div", { class: "tv-pop tv-scenes" },
    h("button", { type: "button", onclick: () => { scrollTopTo(0); closePops(); } }, "처음으로"),
    scenes.map((s, i) => h("button", { type: "button", onclick: () => goScene(i) }, h("i", {}, pad(s.no, 2)), s.m.title || `장면 ${s.no}`)));
  if (!scenes.length) sceneMenu.append(h("p", { class: "tv-pop-note" }, "장면 구분이 없는 로그입니다."));
  const sceneBtn = h("button", { type: "button", class: "tv-tbtn" }, "장면 ▾");

  const filtBox = h("div", { class: "tv-pop tv-filter" },
    h("p", { class: "tv-pop-h" }, "캐릭터"),
    names.map((n) => h("label", {}, h("input", { type: "checkbox", checked: true, onchange: (ev) => { ev.target.checked ? f.names.delete(n) : f.names.add(n); apply(); } }),
      h("span", { style: `color:${n === "SYSTEM" ? "#bdb9ae" : lift(chars[n]?.color)}` }, n))),
    chans.length > 1 ? [h("p", { class: "tv-pop-h" }, "채널"),
      chans.map((c) => h("label", {}, h("input", { type: "checkbox", checked: true, onchange: (ev) => { ev.target.checked ? f.chans.delete(c) : f.chans.add(c); apply(); } }), c))] : "");
  const filtBtn = h("button", { type: "button", class: "tv-tbtn" }, "필터 ▾");
  const rollBtn = h("button", { type: "button", class: "tv-tbtn", title: "주사위 판정 줄을 숨기거나 보입니다.", onclick: () => { f.rolls = !f.rolls; rollBtn.textContent = f.rolls ? "판정 숨김" : "판정 보기"; apply(); } }, "판정 숨김");
  const search = h("input", { type: "text", class: "tv-search", placeholder: "search", "aria-label": "로그 내 검색", autocomplete: "off" });
  const found = h("span", { class: "tv-found" });
  let st = 0;
  search.addEventListener("input", () => { clearTimeout(st); st = setTimeout(() => { f.q = search.value.trim(); apply(); }, 160); });
  const replayBtn = h("button", { type: "button", class: "tv-tbtn", onclick: () => startReplay() }, "▶ 리플레이");

  const tools = h("div", { class: "tv-tools" },
    h("a", { class: "btn ghost back", href: backHref }, "목록으로"),
    h("div", { class: "tv-ttl" }, entry.title),
    h("div", { class: "tv-trow" }, pop(sceneBtn, sceneMenu), pop(filtBtn, filtBox), rollBtn, replayBtn,
      pl.length ? pop(bgmBtn, bgmPanel) : "",
      owner ? h("a", { class: "tv-tbtn", href: `#/edit/${entry.id}` }, "수정") : "",
      h("div", { class: "tv-sw" }, search, found)));

  /* 머리말: 썸네일 + 제목 + 작은 정보 */
  const meta = metaOf(entry);
  const link = meta.link || data.room;
  const cover = imgUrl(entry.cover);
  const info = [["DATE", periodOf(meta)], ["TIME", meta.time], ["KPC", meta.kp], ["PC", meta.pl]].filter(([, v]) => v);
  const sysName = meta.sys || data.system;
  const thumb = h("div", { class: "tv-cover" + (cover ? "" : " none"), title: cover ? "눌러서 크게 보기" : "", onclick: () => cover && openImage(cover) });
  if (cover) thumb.style.backgroundImage = `url('${cover.replace(/'/g, "%27")}')`;
  const head = h("header", { class: "tv-head hd2" }, thumb,
    h("div", { class: "tv-hmain" },
      h("div", { class: "tv-kick" }, [seriesOf(entry), `FILE No. ${pad(entry.no ?? entry.id)}`].join(" · ")),
      sysName ? h("span", { class: "tv-sys" }, sysName) : "",
      h("h2", {}, entry.title),
      info.length ? h("dl", {}, info.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))) : (meta.note ? h("p", {}, meta.note) : ""),
      /^https?:\/\//.test(link) ? h("a", { class: "btn ghost", href: link, target: "_blank", rel: "noopener noreferrer" }, "세션 링크 바로가기 ↗") : ""));

  /* 필터·검색 */
  function mark(textEl, text, q) {
    if (!textEl) return;
    textEl.replaceChildren();
    if (!q) { textEl.append(text); return; }
    const low = text.toLowerCase(), qq = q.toLowerCase();
    let i = 0, j;
    while ((j = low.indexOf(qq, i)) >= 0) {
      if (j > i) textEl.append(text.slice(i, j));
      textEl.append(h("mark", {}, text.slice(j, j + q.length)));
      i = j + q.length;
    }
    textEl.append(text.slice(i));
  }
  function apply() {
    if (replay.on) exitReplay(true);
    const q = f.q.toLowerCase();
    let n = 0;
    for (const it of items) {
      let hide = false;
      if (q) {
        hide = !(it.kind === "say" && !it.m.d && String(it.m.x).toLowerCase().includes(q) && !f.names.has(it.m.n) && !f.chans.has(it.m.ch || "main"));
        if (!hide) n++;
        if (it.kind === "say") mark(it.textEl, it.m.x, hide ? "" : f.q);
      } else {
        if (it.kind === "say") {
          hide = f.names.has(it.m.n) || f.chans.has(it.m.ch || "main") || (!f.rolls && !!it.m.d);
          mark(it.textEl, it.m.x, "");
        } else if (it.kind === "san") hide = !f.rolls;
      }
      it.el.hidden = hide;
    }
    found.textContent = q ? `${n}건` : "";
  }

  /* 리플레이 */
  const replay = { on: false, playing: false, speed: 1, k: 0, timer: 0, list: [] };
  const rBtn = h("button", { type: "button", class: "tv-rbtn", "aria-label": "재생·일시정지" });
  const rBar = h("input", { type: "range", class: "tv-rprog", min: "0", max: "0", step: "1", value: "0", "aria-label": "진행" });
  const rCount = h("span", { class: "tv-rcount" });
  const rSpeed = h("button", { type: "button", class: "tv-rspeed", title: "속도", onclick: () => {
    replay.speed = replay.speed === 1 ? 2 : replay.speed === 2 ? 4 : 1; rSpeed.textContent = `${replay.speed}×`;
  } }, "1×");
  const rEnd = h("button", { type: "button", class: "tv-rend", onclick: () => exitReplay(false) }, "끝까지 보기");
  const rBox = h("div", { class: "tv-replay", hidden: true }, rBtn, rSpeed, rBar, rCount, rEnd);

  const showUpTo = (k) => {
    replay.k = k;
    replay.list.forEach((it, i) => it.el.classList.toggle("rv", i < k));
    rBar.max = String(replay.list.length); rBar.value = String(k);
    rCount.textContent = `${k} / ${replay.list.length}`;
    const last = replay.list[k - 1];
    if (last) { curMark = last.mark; if (mode === "scene") applyBgm(); }
  };
  const delayFor = (it) => Math.min(3200, 520 + (it.kind === "say" ? String(it.m.x || "").length * 42 : 0)) / replay.speed;
  const tick = () => {
    clearTimeout(replay.timer);
    if (!replay.on || !replay.playing) return;
    if (replay.k >= replay.list.length) { replay.playing = false; syncR(); return; }
    const it = replay.list[replay.k];
    showUpTo(replay.k + 1);
    scrollToBottom();
    replay.timer = setTimeout(tick, delayFor(it));
  };
  function syncR() { rBtn.classList.toggle("playing", replay.playing); }
  rBtn.addEventListener("click", () => {
    if (replay.k >= replay.list.length) showUpTo(0);
    replay.playing = !replay.playing; syncR(); tick();
  });
  rBar.addEventListener("input", () => { replay.playing = false; syncR(); clearTimeout(replay.timer); showUpTo(Number(rBar.value)); });
  function startReplay() {
    if (replay.on) { exitReplay(true); return; }
    replay.list = items.filter((it) => !it.el.hidden);
    if (!replay.list.length) return;
    replay.on = true; replay.playing = true;
    root.classList.add("replaying"); rBox.hidden = false; replayBtn.textContent = "■ 리플레이 끄기";
    (innerScroller() || window).scrollTo({ top: 0 });
    showUpTo(0); syncR(); tick();
  }
  function exitReplay(keepPos) {
    clearTimeout(replay.timer);
    replay.on = false; replay.playing = false;
    root.classList.remove("replaying"); rBox.hidden = true; replayBtn.textContent = "▶ 리플레이";
    items.forEach((it) => it.el.classList.remove("rv"));
    if (!keepPos) scrollToBottom();
  }

  /* 스크롤을 따라 현재 위치 찾기 (음악이 바뀌는 자리: 장면·음악 전환) */
  // 화면 위쪽 기준선보다 위에 있는 마지막 표시가 '지금 장면'이다. 폰(페이지 전체 스크롤)과 PC(오른쪽 면 스크롤) 모두 같은 방식으로 잰다.
  function updateMark() {
    if (!root.isConnected || !marks.length) return;
    const sc = innerScroller();
    const line = (sc ? sc.getBoundingClientRect().top : 0) + stuckH() + 40;
    let cur = -1;
    for (let i = 0; i < marks.length; i++) {
      if (marks[i].el.getBoundingClientRect().top <= line) cur = i; else break;
    }
    if (cur !== curMark) { curMark = cur; if (mode === "scene") applyBgm(); }
  }
  let raf = 0;
  const onScroll = () => {
    if (raf || replay.on) return;
    raf = requestAnimationFrame(() => { raf = 0; updateMark(); });
  };
  // 캡처 단계로 받으면 오른쪽 면이든 페이지 전체든 스크롤을 모두 잡는다.
  addEventListener("scroll", onScroll, { passive: true, capture: true });
  // 다른 화면으로 가면 음악을 멈추고 정리한다
  const guard = setInterval(() => {
    if (root.isConnected) return;
    clearInterval(guard); audio.pause(); clearTimeout(replay.timer);
    removeEventListener("scroll", onScroll, { capture: true });
    for (const ev of ["touchend", "pointerup", "click"]) document.removeEventListener(ev, resume, true);
    if ("mediaSession" in navigator) {
      for (const a of ["play", "pause"]) { try { navigator.mediaSession.setActionHandler(a, null); } catch { /* */ } }
      try { navigator.mediaSession.metadata = null; } catch { /* */ }
    }
  }, 800);

  root.append(tools, head, ...(bgmBar ? [bgmBar] : []), feed, rBox);
  return root;
}
