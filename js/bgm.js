// BGM 리모컨: 사이트 전체에서 하나만 쓰는 재생목록.
// 곡은 mp3 같은 음악 파일(깃헙 media 폴더 또는 컴퓨터에서 올린 파일)이다. 예전에 넣어 둔 유튜브 곡도 그대로 재생된다.
// 들어오면 정지 상태이고, 방문자가 재생을 눌러야 시작한다. 재생목록은 오너만 그 자리에서 고친다.
// 다른 페이지가 자기 리모컨을 쓰고 싶을 때는 setVisible(false)로 이 리모컨을 숨긴다.
import { createNaru } from "https://sdk.naru.pub/sdk/1.2.0/naru.js";
import { h, mediaUrl, safeUrl } from "./util.js";
import { mapMedia } from "./mediamap.js";
import { uploadMedia, isMediaRef, fileTitle } from "./upload.js";

const naru = createNaru({ site: "mistynocturn" });

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
};
const KEY = { vol: "dk_bgm_vol", shuffle: "dk_bgm_shuffle", repeat: "dk_bgm_repeat", open: "dk_bgm_open" };

const svg = (inner, fill = true) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${inner}</svg>`;
const ICON = {
  play: svg('<path d="M8 5.2v13.6L19.4 12z"/>'),
  pause: svg('<path d="M7 5h3.8v14H7zM13.2 5H17v14h-3.8z"/>'),
  prev: svg('<path d="M6 5h2.2v14H6zM19.5 5.4v13.2L9.6 12z"/>'),
  next: svg('<path d="M15.8 5H18v14h-2.2zM4.5 5.4v13.2L14.4 12z"/>'),
  shuffle: svg('<path d="M3 7h3.4c4.8 0 5.6 10 10.6 10H21M3 17h3.4c1.7 0 2.9-1.3 3.8-2.9M13.8 8.6C14.8 7.6 15.9 7 17.4 7H21M18.4 4L21 7l-2.6 3M18.4 14L21 17l-2.6 3"/>', false),
  repeat: svg('<path d="M17 2.5l3 3-3 3M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3M20 13v1.5a4 4 0 0 1-4 4H4"/>', false),
  vol: svg('<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>', false),
  plus: svg('<path d="M12 5v14M5 12h14"/>', false),
  minus: svg('<path d="M6 6l12 12M18 6L6 18"/>', false),
};
const ico = (name) => { const s = h("span", { class: "ico" }); s.innerHTML = ICON[name]; return s; };

const fmt = (s) => {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
};
const rid = () => Math.random().toString(36).slice(2, 8);
const ID_RE = /^[\w-]{11}$/;
const AUDIO_RE = /\.(mp3|m4a|ogg|wav|flac|aac)$/i;

// 곡 주소: media/… 경로는 깃헙 주소로, https 주소는 그대로.
const srcUrl = (t) => (t.src.startsWith("media/") ? mediaUrl(t.src) : mapMedia(t.src));

let apiPromise = null;
const loadApi = () => (apiPromise ||= new Promise((res, rej) => {
  if (window.YT?.Player) { res(); return; }
  const prev = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => { prev?.(); res(); };
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  s.onerror = () => { apiPromise = null; rej(new Error("YouTube를 불러오지 못했어요.")); };
  document.head.append(s);
}));

// 저장된 곡: { k, src, id, title, sub }. src 가 있으면 음악 파일, 없고 id 가 있으면 예전 유튜브 곡.
const clean = (data) => (Array.isArray(data?.tracks) ? data.tracks : [])
  .map((t) => ({
    k: String(t?.k || rid()),
    id: ID_RE.test(String(t?.id || "")) ? String(t.id) : "",
    src: safeUrl(String(t?.src || "")),
    title: String(t?.title || ""),
    sub: String(t?.sub || ""),
  }))
  .filter((t) => t.src || t.id);

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  document.head.append(h("style", {}, `
.bgm-addbtn{display:block;width:100%;margin-top:.55rem;padding:.5rem .6rem;border:0;border-radius:0;background:rgba(23,22,26,.08);color:#17161a;font:inherit;font-size:.78rem;cursor:pointer;text-align:center}
.bgm-addbtn:hover{background:rgba(23,22,26,.16)}
.bgm-addbtn:disabled{opacity:.6;cursor:default}
`));
}

export function initBgm({ getData, save, isOwner, toast }) {
  injectCss();
  let tracks = clean(getData());
  let owner = isOwner();
  let cur = 0, playing = false, order = [], player = null, playerReady = null, errStreak = 0, dragging = false, ticker = 0, saveTimer = 0;
  let loadedK = ""; // 음악 파일 플레이어에 지금 실려 있는 곡
  const bad = new Set();
  const audio = new Audio();
  audio.preload = "none";
  let vol = Number(ls.get(KEY.vol)); if (!Number.isFinite(vol) || ls.get(KEY.vol) === null) vol = 70;
  audio.volume = vol / 100;
  let shuffle = ls.get(KEY.shuffle) === "1";
  let repeat = ["off", "all", "one"].includes(ls.get(KEY.repeat)) ? ls.get(KEY.repeat) : "off";
  let open = ls.get(KEY.open) === "1";

  const isFile = () => !!tracks[cur]?.src; // 지금 곡이 음악 파일인가(아니면 예전 유튜브 곡)

  /* ── 뼈대 ── */
  const host = h("div", { class: "bgm-yt" }, h("div"));
  const eq = h("span", { class: "bgm-eq", "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("i"));
  const kicker = h("span", { class: "bgm-kicker" }, "PAUSED");
  const title = h("div", { class: "bgm-title" });
  const subEl = h("div", { class: "bgm-sub" });
  const toggle = h("button", { class: "bgm-toggle", type: "button", "aria-label": "재생목록 펼치기", "aria-expanded": "false" });
  const seek = h("input", { class: "bgm-seek", type: "range", min: "0", max: "1000", step: "1", value: "0", "aria-label": "재생 위치" });
  const tCur = h("span", { class: "bgm-time" }, "0:00");
  const tDur = h("span", { class: "bgm-time" }, "0:00");
  const bShuffle = h("button", { class: "bgm-b bgm-shuffle", type: "button", "aria-label": "셔플" }, ico("shuffle"));
  const bPrev = h("button", { class: "bgm-b", type: "button", "aria-label": "이전 곡" }, ico("prev"));
  const bPlay = h("button", { class: "bgm-play", type: "button", "aria-label": "재생" });
  const bNext = h("button", { class: "bgm-b", type: "button", "aria-label": "다음 곡" }, ico("next"));
  const bRepeat = h("button", { class: "bgm-b bgm-repeat", type: "button", "aria-label": "반복 없음" }, ico("repeat"));
  const volRange = h("input", { class: "bgm-seek bgm-volr", type: "range", min: "0", max: "100", step: "1", value: String(vol), "aria-label": "볼륨" });
  const volPop = h("div", { class: "bgm-vol-pop", hidden: true }, volRange);
  const bVol = h("button", { class: "bgm-b", type: "button", "aria-label": "볼륨" }, ico("vol"));
  const listEl = h("ul", { class: "bgm-list" });
  const addBtn = h("button", { class: "bgm-addbtn", type: "button" }, "＋ 곡 추가");
  const addIn = h("input", { type: "file", accept: "audio/*,.mp3,.m4a,.ogg,.wav", multiple: true, hidden: true });
  const hint = h("p", { class: "bgm-hint" }, "아직 곡이 없어요. 아래 ‘＋ 곡 추가’를 눌러 깃헙에서 고르거나 음악 파일을 올려 주세요.");
  const listWrap = h("div", { class: "bgm-listwrap" }, listEl, hint, addBtn, addIn);
  const card = h("div", { class: "bgm-card" },
    listWrap,
    h("div", { class: "bgm-head" },
      h("div", { class: "bgm-info" }, h("div", { class: "bgm-kick" }, kicker, eq), title, subEl),
      toggle),
    h("div", { class: "bgm-prog" }, tCur, seek, tDur),
    h("div", { class: "bgm-ctl" }, bShuffle, bPrev, bPlay, bNext, bRepeat, h("span", { class: "bgm-volbox" }, volPop, bVol)));
  const root = h("div", { class: "bgm", role: "region", "aria-label": "배경음악 리모컨" }, card, host);

  /* ── 순서 ── */
  const buildOrder = (keepCur = true) => {
    const idx = tracks.map((_, i) => i);
    if (shuffle) {
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      if (keepCur && cur >= 0) { const p = idx.indexOf(cur); if (p > 0) [idx[0], idx[p]] = [idx[p], idx[0]]; }
    }
    order = idx;
  };

  /* ── 화면 갱신 ── */
  const shown = () => tracks[cur] || tracks[0] || null;
  const nameOf = (t) => t.title || (t.fetching ? "불러오는 중…" : "제목 없음");
  const REPEAT_KO = { off: "반복 없음", all: "재생목록 반복", one: "한 곡 반복" };

  function paint() {
    const t = shown();
    root.hidden = !owner && !tracks.length;
    document.body.classList.toggle("has-bgm", !root.hidden);
    root.classList.toggle("playing", playing);
    kicker.textContent = playing ? "NOW PLAYING" : "PAUSED";
    title.textContent = t ? nameOf(t) : "재생목록이 비어 있어요";
    subEl.textContent = t ? t.sub : (owner ? "＋ 곡 추가를 눌러 음악을 넣어 주세요" : "");
    bPlay.innerHTML = playing ? ICON.pause : ICON.play;
    bPlay.setAttribute("aria-label", playing ? "일시정지" : "재생");
    bPlay.disabled = !tracks.length;
    bShuffle.classList.toggle("on", shuffle);
    bShuffle.setAttribute("aria-pressed", String(shuffle));
    bShuffle.title = shuffle ? "셔플 켜짐" : "셔플 꺼짐";
    bRepeat.classList.toggle("on", repeat !== "off");
    bRepeat.classList.toggle("one", repeat === "one");
    bRepeat.setAttribute("aria-label", REPEAT_KO[repeat]);
    bRepeat.title = REPEAT_KO[repeat];
    toggle.innerHTML = open ? ICON.minus : ICON.plus;
    toggle.setAttribute("aria-label", open ? "재생목록 접기" : "재생목록 펼치기");
    toggle.setAttribute("aria-expanded", String(open));
    listWrap.hidden = !open;
    addBtn.hidden = !owner;
    hint.hidden = !(owner && !tracks.length);
    listEl.classList.toggle("owner", owner);
    listEl.querySelectorAll(".bgm-row").forEach((li) => {
      const i = tracks.findIndex((x) => x.k === li.dataset.k);
      li.classList.toggle("active", i === cur);
      li.classList.toggle("bad", bad.has(li.dataset.k));
    });
    if ("mediaSession" in navigator && t) {
      try { navigator.mediaSession.metadata = new MediaMetadata({ title: t.title || "BGM", artist: t.sub || "DKade" }); } catch { /* 지원 안 함 */ }
    }
  }

  /* ── 재생 위치 ── */
  const curTime = () => { try { return isFile() ? audio.currentTime : (player?.getCurrentTime?.() || 0); } catch { return 0; } };
  const curDur = () => {
    try { return isFile() ? (Number.isFinite(audio.duration) ? audio.duration : 0) : (player?.getDuration?.() || 0); } catch { return 0; }
  };
  const seekTo = (sec) => { try { if (isFile()) audio.currentTime = sec; else player?.seekTo?.(sec, true); } catch { /* 준비 전 */ } };
  const stopHere = () => {
    try { if (isFile()) { audio.pause(); audio.currentTime = 0; } else { player?.seekTo?.(0, true); player?.pauseVideo?.(); } } catch { /* */ }
  };

  function setProgress(c, d) {
    const p = d > 0 ? Math.min(1000, Math.round((c / d) * 1000)) : 0;
    if (!dragging) seek.value = String(p);
    seek.style.setProperty("--p", `${Number(seek.value) / 10}%`);
    tCur.textContent = fmt(dragging ? (Number(seek.value) / 1000) * d : c);
    tDur.textContent = fmt(d);
  }
  const tick = () => {
    if (!isFile() && !player?.getCurrentTime) return;
    setProgress(curTime(), curDur());
  };
  const startTicker = () => { if (!ticker) ticker = setInterval(tick, 400); };
  const stopTicker = () => { clearInterval(ticker); ticker = 0; };

  /* ── 목록 그리기 ── */
  function rowFor(t, i) {
    const no = h("button", { class: "bgm-no", type: "button", "aria-label": `${i + 1}번 곡 재생` }, h("b", {}, String(i + 1)), h("span", { class: "bgm-eq mini", "aria-hidden": "true" }, h("i"), h("i"), h("i")));
    const tt = h("span", { class: "bgm-tt" }, nameOf(t));
    const ts = h("span", { class: "bgm-ts" }, t.sub);
    const li = h("li", { class: "bgm-row", "data-k": t.k }, no, h("div", { class: "bgm-t" }, tt, ts));
    const play = () => playIndex(tracks.findIndex((x) => x.k === t.k));
    if (!owner) { li.addEventListener("click", play); li.tabIndex = 0; li.addEventListener("keydown", (ev) => { if (ev.key === "Enter") play(); }); return li; }
    no.addEventListener("click", play);
    const editIn = (el, field, ph) => el.addEventListener("click", () => {
      const input = h("input", { class: "bgm-edit", type: "text", value: t[field], maxlength: 120, placeholder: ph });
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        if (ok && input.value.trim() !== t[field]) { t[field] = input.value.trim(); commit(); }
        renderList();
      };
      input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") finish(true); else if (ev.key === "Escape") finish(false); });
      input.addEventListener("blur", () => finish(true));
      el.replaceWith(input); input.focus(); input.select();
    });
    editIn(tt, "title", "제목");
    editIn(ts, "sub", "부제 (가수 등)");
    tt.title = "눌러서 제목 고치기"; ts.title = "눌러서 부제 고치기";
    const grip = h("span", { class: "bgm-grip", title: "끌어서 순서 바꾸기", "aria-hidden": "true" });
    const del = h("button", { class: "bgm-del", type: "button", "aria-label": "곡 지우기", title: "지우기" }, "×");
    del.addEventListener("click", () => removeAt(tracks.findIndex((x) => x.k === t.k)));
    grip.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      grip.setPointerCapture(ev.pointerId);
      li.classList.add("drag");
      const move = (e) => {
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".bgm-row");
        if (over && over !== li && over.parentNode === listEl) {
          const r = over.getBoundingClientRect();
          listEl.insertBefore(li, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
        }
      };
      const up = () => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
        grip.removeEventListener("pointercancel", up);
        li.classList.remove("drag");
        const keys = [...listEl.children].map((x) => x.dataset.k);
        const curK = tracks[cur]?.k;
        tracks.sort((a, b) => keys.indexOf(a.k) - keys.indexOf(b.k));
        cur = Math.max(0, tracks.findIndex((x) => x.k === curK));
        buildOrder(); renderList(); commit();
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
      grip.addEventListener("pointercancel", up);
    });
    li.append(grip, del);
    return li;
  }

  function renderList() {
    listEl.replaceChildren(...tracks.map(rowFor));
    paint();
  }

  /* ── 저장 ── */
  function commit() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try { await save(JSON.stringify({ tracks: tracks.map(({ k, id, src, title: ti, sub }) => ({ k, id, src, title: ti, sub })) })); }
      catch (e) { toast(e?.message || "재생목록을 저장하지 못했어요."); }
    }, 500);
  }

  /* ── 곡 추가·삭제 ── */
  function silence() {
    try { player?.stopVideo?.(); } catch { /* */ }
    audio.pause();
    playing = false; stopTicker();
  }

  function removeAt(i) {
    if (i < 0) return;
    const curK = tracks[cur]?.k;
    const [t] = tracks.splice(i, 1);
    if (t.k === curK) {
      cur = Math.max(0, Math.min(i, tracks.length - 1));
      if (playing) { if (tracks.length) playIndex(cur); else silence(); }
      else if (loadedK === t.k) { audio.pause(); loadedK = ""; }
    } else cur = Math.max(0, tracks.findIndex((x) => x.k === curK));
    buildOrder(); renderList(); commit();
    toast("지웠어요.", ["되돌리기", () => {
      const k2 = tracks[cur]?.k;
      tracks.splice(Math.min(i, tracks.length), 0, t);
      cur = Math.max(0, tracks.findIndex((x) => x.k === k2));
      buildOrder(); renderList(); commit();
    }]);
  }

  // 음악 파일 추가: 컴퓨터에서 고른 파일은 나루에 올리고, 깃헙·주소로 고른 파일은 경로만 적는다.
  // (파일 고르는 창은 imgsource.js 의 메뉴가 먼저 떠서 '컴퓨터 / 깃헙 / 주소'를 고르게 해 준다.)
  async function addFiles(files) {
    const list = files.filter((f) => isMediaRef(f) || /^audio\//.test(f.type) || AUDIO_RE.test(f.name || ""));
    if (!list.length) { toast("음악 파일(mp3 등)을 골라 주세요."); return; }
    addBtn.disabled = true;
    let ok = 0;
    try {
      for (let i = 0; i < list.length; i++) {
        addBtn.textContent = `추가하는 중… ${i + 1}/${list.length}`;
        const f = list[i];
        const r = await uploadMedia(naru, f);
        const src = safeUrl(r.url);
        if (!src) throw new Error("올린 파일의 주소를 알 수 없어요.");
        tracks.push({ k: rid(), id: "", src, title: fileTitle(f), sub: "" });
        ok++;
        buildOrder(); renderList(); commit();
      }
    } catch (e) {
      toast(e?.code === "ACCESS_DENIED"
        ? "음악 파일 올리기가 꺼져 있어요. 나루 ‘사이트 접근’의 방문자 업로드를 ‘모든 형식 받기’로 바꾸거나, ‘깃헙에서 선택하기’를 써 주세요."
        : (e?.message || "곡을 추가하지 못했어요."));
    } finally {
      addBtn.disabled = false; addBtn.textContent = "＋ 곡 추가";
    }
    if (ok) toast(`${ok}곡을 넣었어요. 제목을 눌러 고칠 수 있어요.`);
  }
  addBtn.addEventListener("click", () => addIn.click());
  addIn.addEventListener("change", () => { const f = [...addIn.files]; addIn.value = ""; if (f.length) addFiles(f); });

  /* ── 재생: 유튜브(예전 곡) ── */
  function ensurePlayer() {
    if (playerReady) return playerReady;
    playerReady = loadApi().then(() => new Promise((res) => {
      player = new YT.Player(host.firstChild, {
        width: 200, height: 200,
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, fs: 0, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: () => { player.setVolume(vol); res(); },
          onStateChange: onState,
          onError: () => { if (!isFile()) onError(); },
        },
      });
    })).catch((e) => { playerReady = null; toast(e.message || "재생을 시작하지 못했어요."); throw e; });
    return playerReady;
  }

  async function playIndex(i) {
    if (i < 0 || i >= tracks.length) return;
    cur = i; paint();
    const t = tracks[i];
    if (t.src) {
      try { player?.pauseVideo?.(); } catch { /* */ }
      loadedK = t.k;
      audio.src = srcUrl(t);
      try { await audio.play(); } catch (e) { if (e?.name !== "AbortError") onError(); }
      return;
    }
    audio.pause(); loadedK = "";
    try { await ensurePlayer(); } catch { return; }
    player.loadVideoById(t.id);
  }

  function step(dir, auto) {
    if (!tracks.length) return;
    if (order.length !== tracks.length) buildOrder();
    let p = order.indexOf(cur) + dir;
    if (p >= order.length || p < 0) {
      if (auto && repeat === "off" && dir > 0) {
        playing = false; stopTicker();
        stopHere();
        paint(); setProgress(0, 0); return;
      }
      if (shuffle && dir > 0) buildOrder(false);
      p = dir > 0 ? 0 : order.length - 1;
    }
    playIndex(order[p]);
  }

  function onState(e) {
    if (isFile()) return; // 음악 파일을 재생 중일 때 유튜브 쪽 신호는 무시
    const S = YT.PlayerState;
    if (e.data === S.PLAYING || e.data === S.BUFFERING) {
      playing = true; errStreak = 0; startTicker();
      const t = tracks[cur];
      if (t && !t.title) {
        try {
          const vt = player.getVideoData?.().title;
          if (vt) { t.title = vt; if (owner) commit(); renderList(); }
        } catch { /* */ }
      }
      paint();
    } else if (e.data === S.PAUSED) {
      playing = false; stopTicker(); tick(); paint();
    } else if (e.data === S.ENDED) {
      if (repeat === "one") { player.seekTo(0, true); player.playVideo(); } else step(1, true);
    }
  }

  function onError() {
    const t = tracks[cur];
    if (t) bad.add(t.k);
    errStreak++;
    if (errStreak >= tracks.length) {
      playing = false; stopTicker(); paint();
      toast("재생할 수 있는 곡이 없어요. 파일 주소를 확인해 주세요.");
      return;
    }
    step(1, true);
  }

  /* ── 재생: 음악 파일 ── */
  audio.addEventListener("playing", () => {
    if (!isFile()) return;
    playing = true; errStreak = 0; startTicker(); paint();
  });
  audio.addEventListener("pause", () => {
    if (!isFile() || audio.ended) return;
    playing = false; stopTicker(); tick(); paint();
  });
  audio.addEventListener("ended", () => {
    if (!isFile()) return;
    if (repeat === "one") { audio.currentTime = 0; audio.play().catch(() => {}); } else step(1, true);
  });
  audio.addEventListener("error", () => { if (isFile() && audio.getAttribute("src")) onError(); });
  audio.addEventListener("loadedmetadata", () => { if (isFile()) tick(); });

  async function togglePlay() {
    if (!tracks.length) return;
    if (isFile()) {
      if (!audio.getAttribute("src") || loadedK !== tracks[cur].k) { await playIndex(cur); return; }
      if (audio.paused) { try { await audio.play(); } catch { await playIndex(cur); } } else audio.pause();
      return;
    }
    if (!player || !playerReady) { await playIndex(cur); return; }
    try {
      const st = player.getPlayerState?.();
      if (playing || st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING) player.pauseVideo();
      else if (st === YT.PlayerState.UNSTARTED || st === -1) await playIndex(cur);
      else player.playVideo();
    } catch { await playIndex(cur); }
  }

  /* ── 버튼 ── */
  bPlay.addEventListener("click", togglePlay);
  bNext.addEventListener("click", () => step(1, false));
  bPrev.addEventListener("click", () => {
    if (curTime() > 3) { seekTo(0); tick(); } else step(-1, false);
  });
  bShuffle.addEventListener("click", () => { shuffle = !shuffle; ls.set(KEY.shuffle, shuffle ? "1" : "0"); buildOrder(); paint(); });
  bRepeat.addEventListener("click", () => {
    repeat = { off: "all", all: "one", one: "off" }[repeat]; ls.set(KEY.repeat, repeat); paint();
  });
  toggle.addEventListener("click", () => { open = !open; ls.set(KEY.open, open ? "1" : "0"); paint(); });
  bVol.addEventListener("click", (ev) => { ev.stopPropagation(); volPop.hidden = !volPop.hidden; });
  document.addEventListener("click", (ev) => { if (!volPop.hidden && !volPop.contains(ev.target)) volPop.hidden = true; });
  const paintVol = () => volRange.style.setProperty("--p", `${vol}%`);
  volRange.addEventListener("input", () => {
    vol = Number(volRange.value); ls.set(KEY.vol, String(vol)); paintVol();
    audio.volume = vol / 100;
    try { player?.setVolume?.(vol); } catch { /* */ }
  });
  seek.addEventListener("input", () => {
    dragging = true;
    setProgress(0, curDur());
  });
  seek.addEventListener("change", () => {
    seekTo((Number(seek.value) / 1000) * curDur());
    dragging = false; tick();
  });
  if ("mediaSession" in navigator) {
    const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* */ } };
    set("play", togglePlay); set("pause", togglePlay);
    set("previoustrack", () => step(-1, false)); set("nexttrack", () => step(1, false));
  }

  /* ── 시작: 정지 상태로 곡 정보만 보여 준다 ── */
  cur = shuffle && tracks.length ? Math.floor(Math.random() * tracks.length) : 0;
  buildOrder();
  paintVol();
  setProgress(0, 0);
  renderList();
  document.body.append(root);

  return {
    // 로그인·로그아웃 뒤에 불러서 오너 표시와 목록을 맞춘다.
    refresh() {
      const now = isOwner();
      const changed = now !== owner;
      owner = now;
      if (changed) renderList(); else paint();
    },
    // 곡이 들어 있는 다른 페이지가 자기 리모컨을 쓸 때 이 리모컨을 숨긴다.
    setVisible(v) { root.classList.toggle("away", !v); },
  };
}
