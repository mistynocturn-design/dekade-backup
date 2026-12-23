// TRPG 세션 편집기 (오너 전용): 세션 정보를 적고 코코포리아 로그(.html)를 가져와 다듬는다.
// 로그가 수천 줄이어도 가볍게 움직이도록: 줄은 한 번에 일부만 그리고(스크롤하면 이어서),
// 줄 하나를 고칠 땐 그 줄만 다시 그리고, 발화자 목록은 눌렀을 때 채운다.
import { h, imgUrl, safeUrl } from "./util.js";
import { parseKokoforia } from "./trpgparse.js";
import { parseTrpg, TRPG_DEFAULT, lift } from "./trpg.js";
import { metaOf, packMeta } from "./trpgseries.js";
import { imageMenu } from "./ghpicker.js";
import { isMediaRef, refPath } from "./upload.js";

const draftKey = (id) => `dk_trpg_draft_${id ?? "new"}`;
const lsGet = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const lsSet = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* 저장 불가 환경 */ } };

// 올리기 전에 이미지를 알맞게 줄인다. (투명한 PNG는 WebP로 줄여서 투명을 지킨다.)
async function prep(file, maxSide, type = "image/webp", q = 0.9) {
  if (!/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 300 * 1024) { bmp.close?.(); return file; }
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bmp.width * scale));
    cv.height = Math.max(1, Math.round(bmp.height * scale));
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close?.();
    const blob = await new Promise((res) => cv.toBlob(res, type, q));
    if (!blob || blob.size >= file.size) return file;
    const ext = type === "image/jpeg" ? "jpg" : "webp";
    return new File([blob], `${(file.name || "image").replace(/\.[^.]+$/, "")}.${ext}`, { type });
  } catch { return file; }
}

function pickFile(accept, multiple, done) {
  const input = h("input", { type: "file", accept, multiple: !!multiple, hidden: true });
  input.addEventListener("change", () => { const fl = [...input.files]; input.remove(); if (fl.length) done(fl); });
  document.body.append(input);
  input.click();
}

// 이미지 주소(또는 경로)를 직접 넣는다. 올리기 한도와 상관없이 쓸 수 있다.
function askImageUrl(current, done) {
  const v = prompt("이미지 주소나 경로를 붙여 넣으세요.\n예) https://…/a.webp  또는  media/trpg/a.webp\n(비우고 확인하면 이미지를 뺍니다.)", current || "");
  if (v == null) return;
  const s = v.trim();
  if (s && !safeUrl(s)) { alert("주소 형식이 올바르지 않습니다. https:// 로 시작하거나 media/… 처럼 적어 주세요."); return; }
  done(s);
}

// 곡 이름: 파일 이름에서 확장자를 뗀다. (깃헙에서 고른 곡은 경로의 마지막 이름만, 띄어쓰기 없는 이름은 하이픈·밑줄을 띄어쓰기로)
const trackTitle = (file) => {
  if (!isMediaRef(file)) return String(file.name || "").replace(/\.[^.]+$/, "");
  let s = refPath(file).split(/[?#]/)[0].split("/").pop() || "";
  try { s = decodeURIComponent(s); } catch { /* 그대로 */ }
  s = s.replace(/\.[^.]+$/, "").trim();
  return /\s/.test(s) ? s : s.replace(/[-_]+/g, " ").trim();
};

const MEDIA_START = "media/trpg";
const STAND_START = "media/trpg/standing"; // 스탠딩 이미지 고르는 창이 처음 열리는 폴더
const PAGE = 60; // 로그 줄을 한 번에 그리는 개수
const CHANNELS = [["main", "메인"], ["info", "정보"], ["other", "잡담"]]; // 코코포리아의 탭

export function renderTrpgEditor(ctx) {
  const { e, r, vc, msg, cancelHref, sortInput, upload, toast, setRight, runSave, removeButton, systems = [] } = ctx;
  let data = parseTrpg(e) || TRPG_DEFAULT();
  if (!data.chars.SYSTEM) data.chars.SYSTEM = { img: "", color: "" };
  let busy = 0, dirty = false, editing = -1, charVer = 0;
  const selected = new Set();
  const keep = new Set(); // 이 화면에서 직접 추가한 인물(대사가 아직 없어도 목록에 남긴다)
  let draftTimer = 0;
  const status = h("span", { class: "msg", "aria-live": "polite", style: "margin:0" });

  /* ── 기본 정보 ── */
  const m0 = metaOf(e);
  const txt = (value, max, placeholder, extra = {}) => h("input", { type: "text", value: value || "", maxlength: max, placeholder, ...extra });
  const f = {
    title: txt(e.title, 200, "예: CREA-GRRR 3", { required: true }),
    series: txt(e.category, 40, "예: CREA-GRRR (같은 이름끼리 한 시리즈로 묶입니다)", { list: "trpg-series" }),
    sys: txt(m0.sys || data.system, 40, "예: Call of Cthulhu 7th"),
    from: txt(m0.from, 10, "2026-07-11"),
    to: txt(m0.to, 10, "하루면 비워 두세요"),
    time: txt(m0.time, 30, "예: 4시간 40분"),
    kp: txt(m0.kp, 50, "KPC 이름"),
    pl: txt(m0.pl, 100, "예: 카디아, 디트리히"),
    link: txt(m0.link || data.room, 180, "https://… (코코포리아 방 주소 등)"),
    tags: h("input", { type: "text", value: e.tags || "", placeholder: "쉼표로 구분" }),
    cover: h("input", { type: "hidden", value: e.cover || "" }),
  };
  const sysList = h("datalist", { id: "trpg-series" }, systems.map((s) => h("option", { value: s })));
  const touch = () => { dirty = true; scheduleDraft(); };
  Object.values(f).forEach((i) => i.addEventListener("input", touch));

  const uploadWith = async (file, kind) => {
    busy++; status.textContent = "올리는 중…";
    try {
      const small = kind === "avatar" ? await prep(file, 640) : kind === "bg" ? await prep(file, 1600, "image/jpeg", 0.85) : kind === "handout" ? await prep(file, 2000) : file;
      return await upload(small);
    } catch (err) {
      const audio = /^audio\//.test(file.type) || /\.(mp3|m4a|ogg|wav|flac|aac)$/i.test(file.name || "");
      toast(audio && err?.code === "ACCESS_DENIED" ? "음악 파일 올리기가 꺼져 있어요. 나루 ‘사이트 접근’의 방문자 업로드를 ‘모든 형식 받기’로 바꾸거나, ‘깃헙에서 선택하기’를 써 주세요." : (err.message || "올리지 못했습니다."));
      throw err;
    } finally { busy--; status.textContent = ""; }
  };

  // 이미지 칸을 누르면: 컴퓨터에서 올리기 / 깃헙에서 선택하기 / 주소 직접 넣기 / 이미지 빼기
  const chooser = (anchor, getCur, kind, onSet) => imageMenu(anchor, {
    has: !!getCur(),
    start: kind === "avatar" ? STAND_START : MEDIA_START,
    onUpload: () => pickFile("image/*", false, async (fs) => {
      try { onSet((await uploadWith(fs[0], kind)).url); } catch { /* 알림은 위에서 */ }
    }),
    onPick: (p) => onSet(p),
    onUrl: () => askImageUrl(getCur(), onSet),
    onClear: () => onSet(""),
  });

  // 썸네일
  const thumb = h("button", { type: "button", class: "te-thumb", title: "썸네일 고르기" });
  thumb.addEventListener("click", () => chooser(thumb, () => f.cover.value, "bg", (u) => { f.cover.value = u; touch(); drawThumb(); }));
  function drawThumb() {
    const u = imgUrl(f.cover.value);
    thumb.classList.toggle("on", !!u);
    thumb.style.backgroundImage = u ? `url('${u.replace(/'/g, "%27")}')` : "";
    thumb.textContent = u ? "" : "＋ 썸네일";
  }

  /* ── 가져오기 ── */
  const importInfo = h("p", { class: "help" });
  const optOther = h("input", { type: "checkbox", checked: true });
  async function importFile(file) {
    let html;
    try { html = await file.text(); } catch { toast("파일을 읽지 못했습니다."); return; }
    const p = parseKokoforia(html);
    if (!p.msgs.length) { toast("코코포리아 로그에서 말풍선을 찾지 못했습니다. 로그 저장(.html) 파일이 맞는지 확인해 주세요."); return; }
    if (optOther.checked) p.msgs = p.msgs.filter((m) => !(m.t === "say" && m.ch === "other"));
    let append = false;
    if (data.msgs.length) {
      if (confirm(`지금 편집 중인 로그(${data.msgs.length}줄)가 있습니다.\n[확인] 뒤에 이어 붙이기\n[취소] 가져오지 않기\n(통째로 바꾸려면 아래에서 먼저 전체 삭제를 누르세요.)`)) append = true; else return;
    }
    data.msgs = append ? data.msgs.concat(p.msgs) : p.msgs;
    for (const [n, c] of Object.entries(p.chars)) if (!data.chars[n]) data.chars[n] = c;
    importInfo.textContent = `${file.name}: ${p.msgs.length}줄을 가져왔어요.`;
    shown = PAGE;
    touch(); drawAll();
  }
  const drop = h("div", { class: "te-drop" },
    h("button", { type: "button", class: "btn", onclick: () => pickFile(".html,.htm,text/html", false, (fs) => importFile(fs[0])) }, "코코포리아 로그 파일 고르기"),
    h("label", { class: "te-opt" }, optOther, "[other] 채널(주사위 오류 등) 제외"),
    h("span", { class: "help" }, "또는 파일을 이 칸에 끌어다 놓으세요."));
  drop.addEventListener("dragover", (ev) => { if (ev.dataTransfer?.types?.includes("Files")) { ev.preventDefault(); drop.classList.add("on"); } });
  drop.addEventListener("dragleave", () => drop.classList.remove("on"));
  drop.addEventListener("drop", (ev) => { ev.preventDefault(); drop.classList.remove("on"); const fl = ev.dataTransfer?.files?.[0]; if (fl) importFile(fl); });

  /* ── 등장인물 ── */
  const charBox = h("div", { class: "te-chars" });
  function renameSpeaker(oldN, newN) {
    newN = newN.trim();
    if (!newN || newN === oldN) return;
    data.msgs.forEach((m) => { if (m.n === oldN) m.n = newN; });
    const o = data.chars[oldN] || { img: "", color: "" };
    const t = data.chars[newN];
    data.chars[newN] = t ? { img: t.img || o.img, color: t.color || o.color } : o;
    delete data.chars[oldN];
    if (keep.delete(oldN)) keep.add(newN);
    touch(); drawAll();
  }
  // 로그 줄의 발화자 글자 색을 다시 맞춘다. (줄을 다시 그리지 않는다.)
  const spkColor = (m) => (m.n === "SYSTEM" ? "#8d897f" : lift(data.chars[m.n]?.color || m.c));
  function recolor() {
    logBox.querySelectorAll(".te-spk").forEach((s) => { if (s._m) s.style.color = spkColor(s._m); });
  }
  // 새 인물 추가: 이름만 정하면 목록에 생기고, 이미지·색은 목록에서 고른다.
  function addChar() {
    const nn = (prompt("새 인물의 이름을 적어 주세요.") || "").trim();
    if (!nn) return;
    if (data.chars[nn]) { toast("이미 있는 이름이에요."); return; }
    data.chars[nn] = { img: "", color: "" };
    keep.add(nn);
    touch(); drawChars();
    toast(`${nn} 님을 추가했어요. 스탠딩 이미지 칸을 눌러 그림을 넣어 주세요.`);
  }
  function drawChars() {
    charVer++;
    const used = new Set(["SYSTEM", ...data.msgs.filter((m) => m.n).map((m) => m.n)]);
    // 대사가 없고 직접 추가하지도, 이미지를 넣지도 않은 인물은 목록에서 정리한다.
    Object.keys(data.chars).forEach((n) => { if (!used.has(n) && !keep.has(n) && !data.chars[n]?.img) delete data.chars[n]; });
    const count = {};
    data.msgs.forEach((m) => { if (m.n) count[m.n] = (count[m.n] || 0) + 1; });
    const all = [...used, ...Object.keys(data.chars).filter((n) => !used.has(n))];
    charBox.replaceChildren(...all.map((n) => {
      const c = data.chars[n] || (data.chars[n] = { img: "", color: "" });
      const url = imgUrl(c.img);
      const av = h("button", { type: "button", class: "te-av" + (url ? "" : " ph"), title: "스탠딩 이미지 고르기" }, url ? "" : "＋");
      av.addEventListener("click", () => chooser(av, () => c.img, "avatar", (u) => { c.img = u; touch(); drawChars(); redrawAvatars(); }));
      if (url) av.style.backgroundImage = `url('${url.replace(/'/g, "%27")}')`;
      const nameIn = h("input", { type: "text", value: n, disabled: n === "SYSTEM", "aria-label": "이름" });
      if (n !== "SYSTEM") nameIn.addEventListener("change", () => renameSpeaker(n, nameIn.value));
      const col = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : "#d9d6cd", "aria-label": "이름 색" });
      col.addEventListener("input", () => { c.color = col.value; touch(); });
      col.addEventListener("change", recolor);
      const lines = count[n] || 0;
      const del = n !== "SYSTEM" && !lines
        ? h("button", { type: "button", class: "te-mini", title: "이 인물 지우기", onclick: () => { delete data.chars[n]; keep.delete(n); touch(); drawChars(); } }, "×")
        : "";
      return h("div", { class: "te-char" }, av,
        h("div", {}, nameIn, h("div", { class: "te-char-sub" }, n === "SYSTEM" ? "GM 나레이션" : col, h("span", {}, `${lines}줄`), del)));
    }));
  }
  // 인물의 기본 스탠딩이 바뀌면, 기본 그림을 쓰는 대사 줄의 작은 스탠딩 칸도 맞춘다.
  function redrawAvatars() {
    logBox.querySelectorAll(".te-lav").forEach((b) => { if (b._m) paintLineAv(b, b._m); });
  }
  function paintLineAv(b, m) {
    const raw = m.av || data.chars[m.n]?.img || "";
    const u = imgUrl(raw);
    b.style.backgroundImage = u ? `url('${u.replace(/'/g, "%27")}')` : "";
    b.style.opacity = m.av ? "1" : (u ? ".6" : "1");
    b.textContent = u ? "" : "＋";
    b.title = m.av ? "이 대사의 스탠딩 이미지 (누르면 바꾸기·빼기)" : "이 대사만 다른 스탠딩 이미지 쓰기 (지금은 인물 기본 이미지)";
  }

  /* ── 재생목록 ── */
  const plBox = h("div", { class: "te-pl" });
  const bgmSel = []; // 로그에 그려진 장면·음악 전환 줄의 음악 선택칸들

  // keep=true(장면): "앞 곡 이어서" 선택지가 있다. keep=false(음악 전환 줄): 곡 또는 "음악 없음"만 고른다.
  function fillBgm(sel, m, keepOpt = true) {
    sel.replaceChildren(
      ...(keepOpt ? [h("option", { value: "-1" }, "앞 장면 곡 이어서")] : []), h("option", { value: "-2" }, "음악 없음"),
      ...data.playlist.map((t, k) => h("option", { value: String(k) }, t.title || `Track ${k + 1}`)));
    const v = Number.isInteger(m.bgm) ? m.bgm : -1;
    sel.value = String(!keepOpt && v === -1 ? -2 : v);
  }
  // 재생목록이 바뀌면 로그를 다시 그리지 않고 음악 선택칸만 새로 채운다.
  function syncBgm() {
    const live = bgmSel.filter((b) => b.sel.isConnected);
    bgmSel.splice(0, bgmSel.length, ...live);
    live.forEach((b) => fillBgm(b.sel, b.m, b.keep));
  }
  function remapBgm(fn) {
    data.msgs.forEach((m) => {
      if ((m.t !== "scene" && m.t !== "bgm") || !Number.isInteger(m.bgm) || m.bgm < 0) return;
      const nv = fn(m.bgm);
      m.bgm = m.t === "bgm" && nv === -1 ? -2 : nv; // 지워진 곡: 장면은 '이어서', 음악 전환 줄은 '음악 없음'
    });
  }
  function drawPlaylist() {
    plBox.replaceChildren(...data.playlist.map((t, i) => {
      const title = h("input", { type: "text", value: t.title || "", placeholder: "곡 이름", "aria-label": "곡 이름" });
      title.addEventListener("input", () => { t.title = title.value; touch(); });
      title.addEventListener("change", syncBgm);
      const url = h("input", { type: "text", value: t.url || "", placeholder: "음악 주소", "aria-label": "음악 주소" });
      url.addEventListener("input", () => { t.url = url.value.trim(); touch(); });
      const mv = (d) => {
        const j = i + d;
        if (j < 0 || j >= data.playlist.length) return;
        remapBgm((k) => (k === i ? j : k === j ? i : k));
        [data.playlist[i], data.playlist[j]] = [data.playlist[j], data.playlist[i]];
        touch(); drawPlaylist(); syncBgm();
      };
      return h("div", { class: "te-pl-row" }, h("i", {}, String(i + 1)), title, url,
        h("button", { type: "button", class: "te-mini", onclick: () => mv(-1), disabled: i === 0 }, "↑"),
        h("button", { type: "button", class: "te-mini", onclick: () => mv(1), disabled: i === data.playlist.length - 1 }, "↓"),
        h("button", { type: "button", class: "te-mini", title: "곡 빼기", onclick: () => {
          data.playlist.splice(i, 1);
          remapBgm((k) => (k === i ? -1 : k > i ? k - 1 : k));
          touch(); drawPlaylist(); syncBgm();
        } }, "×"));
    }));
    if (!data.playlist.length) plBox.append(h("p", { class: "help" }, "아직 곡이 없습니다. 아래 ‘음악 추가’를 눌러 주세요."));
  }
  const plBtns = h("div", { class: "te-row" },
    h("button", { type: "button", class: "btn ghost small", onclick: () => pickFile("audio/*,.mp3,.m4a,.ogg,.wav", true, async (fs) => {
      let n = 0;
      for (const fl of fs) {
        try { const u = await uploadWith(fl, "audio"); data.playlist.push({ title: trackTitle(fl), url: u.url }); n++; } catch { break; }
      }
      if (n) { touch(); drawPlaylist(); syncBgm(); } // 여러 곡을 골라도 한 번만 그린다
    }) }, "음악 추가"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => { data.playlist.push({ title: "", url: "" }); touch(); drawPlaylist(); syncBgm(); } }, "빈 칸 추가"),
    h("span", { class: "help", style: "margin:0" }, "‘음악 추가’를 누르면 컴퓨터에서 올리기 · 깃헙에서 선택하기 · 주소 직접 넣기 중에서 고를 수 있어요. 컴퓨터에서 올린 음악은 나루 저장 공간(전체 250MB)을 씁니다."));

  /* ── 로그 줄 ── */
  const logBox = h("div", { class: "te-log" });
  const countEl = h("p", { class: "ce-count" });
  const moreBtn = h("button", { type: "button", class: "btn ghost small" });
  const moreEl = h("div", { class: "te-row te-more", hidden: true }, moreBtn);
  let shown = PAGE, rendered = 0, scCount = 0;
  const sceneNo = (idx) => data.msgs.slice(0, idx + 1).filter((m) => m.t === "scene").length;

  // 이미지 칸: 눌러서 올리기·깃헙에서 고르기·주소 넣기
  const imgSlot = (url, label, kind, onSet) => {
    const u = imgUrl(url);
    const b = h("button", { type: "button", class: "te-img" + (u ? "" : " ph"), title: `${label} 고르기` }, u ? "" : label);
    b.addEventListener("click", () => chooser(b, () => url, kind, onSet));
    if (u) b.style.backgroundImage = `url('${u.replace(/'/g, "%27")}')`;
    return b;
  };

  function insertAt(i, item) { data.msgs.splice(i, 0, item); if (i < shown) shown++; touch(); drawLog(); }
  function mover(i, d) { const j = i + d; if (j < 0 || j >= data.msgs.length) return; [data.msgs[i], data.msgs[j]] = [data.msgs[j], data.msgs[i]]; touch(); drawLog(); }
  const tool = (label, fn, title) => h("button", { type: "button", class: "te-mini", title, onclick: (ev) => { ev.stopPropagation(); fn(); } }, label);
  const newBgm = () => ({ t: "bgm", bgm: data.playlist.length ? 0 : -2 });

  // 새 대사를 at 번째 자리에 넣고 바로 고칠 수 있게 연다. 발화자와 탭은 가까운 앞 대사를 따라간다.
  function addSay(at, ref) {
    let n = "", ch = "main";
    if (ref && ref.t === "say") { n = ref.n; ch = ref.ch || "main"; }
    else {
      for (let k = Math.min(at, data.msgs.length) - 1; k >= 0; k--) {
        const x = data.msgs[k];
        if (x.t === "say") { n = x.n; ch = x.ch || "main"; break; }
      }
    }
    if (!n) n = Object.keys(data.chars).find((k) => k !== "SYSTEM") || "SYSTEM";
    editing = at;
    insertAt(at, { t: "say", n, c: data.chars[n]?.color || "", ch, x: "" });
    drawChars();
  }

  const delBtn = h("button", { type: "button", class: "btn ghost small", disabled: true, onclick: () => {
    if (!selected.size) return;
    if (!confirm(`선택한 ${selected.size}줄을 삭제할까요?`)) return;
    data.msgs = data.msgs.filter((m) => !selected.has(m)); selected.clear(); touch(); drawLog(); drawChars();
  } }, "선택 삭제");

  // 줄 하나만 다시 그린다.
  function redrawRow(m) {
    const i = data.msgs.indexOf(m);
    const old = i >= 0 ? logBox.children[i] : null;
    if (!old) { drawLog(); return; }
    old.replaceWith(rowFor(m, i));
  }

  function rowFor(m, i, scn) {
    const pick = h("input", { type: "checkbox", class: "te-pick", checked: selected.has(m), "aria-label": "선택", onchange: (ev) => {
      ev.target.checked ? selected.add(m) : selected.delete(m); delBtn.textContent = `선택 삭제 (${selected.size})`; delBtn.disabled = !selected.size;
    } });
    const tools = h("div", { class: "te-tools" },
      tool("＋대사", () => addSay(data.msgs.indexOf(m) + 1, m), "이 줄 아래에 새 대사 넣기"),
      tool("＋장면", () => insertAt(data.msgs.indexOf(m), { t: "scene", title: "", bgm: -1 }), "이 줄 위에 장면 나누기"),
      tool("＋음악", () => insertAt(data.msgs.indexOf(m), newBgm()), "이 줄 위에서 음악 바꾸기 (장면이 아니어도 됩니다)"),
      tool("＋이미지", () => insertAt(data.msgs.indexOf(m), { t: "image", img: "", cap: "" }), "이 줄 위에 일반 이미지 (세션방 상태 캡처 등)"),
      tool("＋핸드아웃", () => insertAt(data.msgs.indexOf(m), { t: "handout", label: "", img: "" }), "이 줄 위에 핸드아웃"),
      tool("↑", () => mover(data.msgs.indexOf(m), -1), "위로"), tool("↓", () => mover(data.msgs.indexOf(m), 1), "아래로"),
      tool("삭제", () => { data.msgs.splice(data.msgs.indexOf(m), 1); selected.delete(m); touch(); drawLog(); drawChars(); }, "이 줄 삭제"));

    if (m.t === "scene") {
      const title = h("input", { type: "text", value: m.title || "", placeholder: "장면 제목", "aria-label": "장면 제목" });
      title.addEventListener("input", () => { m.title = title.value; touch(); });
      const bgm = h("select", { "aria-label": "이 장면의 음악" });
      fillBgm(bgm, m, true);
      bgmSel.push({ sel: bgm, m, keep: true });
      bgm.addEventListener("change", () => { m.bgm = Number(bgm.value); touch(); });
      return h("div", { class: "te-row-scene" }, pick, h("b", {}, `SCENE ${String(scn ?? sceneNo(i)).padStart(2, "0")}`), title,
        h("label", { class: "te-bgm" }, "음악", bgm), tools);
    }
    if (m.t === "bgm") {
      const bgm = h("select", { "aria-label": "여기서 바꿀 음악" });
      fillBgm(bgm, m, false);
      bgmSel.push({ sel: bgm, m, keep: false });
      bgm.addEventListener("change", () => { m.bgm = Number(bgm.value); touch(); });
      return h("div", { class: "te-row-scene" }, pick, h("b", {}, "♪ MUSIC"),
        h("span", { class: "help", style: "margin:0;flex:1" }, "여기서부터 이 곡으로 바뀝니다"),
        h("label", { class: "te-bgm" }, "음악", bgm), tools);
    }
    if (m.t === "image") {
      const cap = h("input", { type: "text", value: m.cap || "", placeholder: "설명 (선택)", "aria-label": "이미지 설명" });
      cap.addEventListener("input", () => { m.cap = cap.value; touch(); });
      return h("div", { class: "te-row-hand" }, pick, h("b", {}, "IMAGE"), cap,
        imgSlot(m.img, "이미지", "handout", (u) => { m.img = u; touch(); redrawRow(m); }), tools);
    }
    if (m.t === "handout") {
      const label = h("input", { type: "text", value: m.label || "", placeholder: "핸드아웃 이름", "aria-label": "핸드아웃 이름" });
      label.addEventListener("input", () => { m.label = label.value; touch(); });
      return h("div", { class: "te-row-hand" }, pick, h("b", {}, "HANDOUT"), label,
        imgSlot(m.img, "이미지", "handout", (u) => { m.img = u; touch(); redrawRow(m); }), tools);
    }
    if (m.t === "san") return h("div", { class: "te-row-san" }, pick, h("span", { class: "te-n" }, m.n), h("span", { class: "te-san" }, `SAN ${m.a} → ${m.b}`), tools);

    const isEdit = editing === i;
    const text = isEdit
      ? (() => {
        const ta = h("textarea", { rows: Math.min(14, Math.max(3, (m.x || "").split("\n").length + 1)), placeholder: "대사를 적어 주세요" }); ta.value = m.x || "";
        const close = () => { editing = -1; redrawRow(m); };
        const done = () => { m.x = ta.value.trim(); touch(); close(); };
        ta.addEventListener("keydown", (ev) => { if (ev.key === "Escape") close(); else if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); done(); } });
        setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
        return h("div", { style: "flex:1;min-width:12rem" }, ta, h("div", { class: "te-row" },
          h("button", { type: "button", class: "btn small", onclick: done }, "확인"),
          h("button", { type: "button", class: "btn ghost small", onclick: close }, "취소"),
          h("span", { class: "ce-hint" }, "Ctrl+Enter 확인 · Esc 취소")));
      })()
      : h("div", { class: "te-text", title: "눌러서 고치기", onclick: () => {
        if (getSelection()?.toString()) return;
        const prev = editing >= 0 ? data.msgs[editing] : null;
        editing = data.msgs.indexOf(m);
        if (prev && prev !== m) redrawRow(prev);
        redrawRow(m);
      } },
        m.d ? `🎲 ${m.d.skill}${m.d.target ? ` · 목표 ${m.d.target} · 주사위 ${m.d.final}` : ` → ${m.d.roll}`}${m.d.res ? ` · ${m.d.res}` : ""}` : (m.x || "(빈 줄)"));

    // 이 대사의 스탠딩 이미지: 흐리게 보이면 인물 기본 이미지, 또렷하면 이 대사만의 이미지
    const lav = h("button", { type: "button", class: "te-lav", "aria-label": "이 대사의 스탠딩 이미지",
      style: "flex:none;width:2.1rem;height:2.1rem;min-width:0;padding:0;border:0;border-radius:0;font-size:.8rem;cursor:pointer;background-color:rgba(217,214,205,.14);color:inherit;background-size:cover;background-position:center top" });
    lav._m = m;
    paintLineAv(lav, m);
    lav.addEventListener("click", () => chooser(lav, () => m.av || "", "avatar", (u) => {
      if (u) m.av = u; else delete m.av;
      touch(); paintLineAv(lav, m);
    }));

    // 발화자 목록은 처음 눌렀을 때 채운다. (줄마다 선택지를 만들면 로그가 길 때 매우 느려진다.)
    const spk = h("select", { class: "te-spk", "aria-label": "발화자", style: `color:${spkColor(m)}` }, h("option", { value: m.n }, m.n));
    spk._m = m;
    const fill = () => {
      if (spk.dataset.ver === String(charVer)) return;
      spk.dataset.ver = String(charVer);
      spk.replaceChildren(...Object.keys(data.chars).map((n) => h("option", { value: n }, n)), h("option", { value: "__new" }, "＋ 새 이름 추가…"));
      spk.value = m.n;
    };
    spk.addEventListener("pointerdown", fill);
    spk.addEventListener("focus", fill);
    spk.addEventListener("change", () => {
      if (spk.value === "__new") {
        const nn = (prompt("새 발화자 이름을 적어 주세요.") || "").trim();
        if (!nn) { spk.value = m.n; return; }
        if (!data.chars[nn]) data.chars[nn] = { img: "", color: "" };
        m.n = nn; if (!m.c) m.c = ""; touch(); drawChars(); redrawRow(m);
        return;
      }
      m.n = spk.value; touch(); drawChars(); redrawRow(m);
    });
    // 코코포리아의 탭: 메인·정보·잡담
    const cur = m.ch || "main";
    const chSel = h("select", { class: "te-chsel", "aria-label": "탭", title: "메인 · 정보 · 잡담 탭", style: "flex:none;width:auto;font-size:.72rem" },
      ...CHANNELS.map(([v, l]) => h("option", { value: v }, l)),
      ...(CHANNELS.some(([v]) => v === cur) ? [] : [h("option", { value: cur }, cur)]));
    chSel.value = cur;
    chSel.addEventListener("change", () => { m.ch = chSel.value; touch(); });
    return h("div", { class: "te-row-say" + (m.n === "SYSTEM" ? " sys" : "") }, pick, lav, spk, chSel, text, isEdit ? "" : tools);
  }

  const listTop = h("div", { class: "te-row" },
    h("button", { type: "button", class: "btn ghost small", onclick: () => addSay(data.msgs.length) }, "맨 끝에 대사 추가"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => insertAt(0, { t: "scene", title: "", bgm: -1 }) }, "맨 앞에 장면 추가"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => { data.msgs.push({ t: "scene", title: "", bgm: -1 }); shown = data.msgs.length; touch(); drawLog(); } }, "맨 끝에 장면 추가"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => { data.msgs.push({ t: "image", img: "", cap: "" }); shown = data.msgs.length; touch(); drawLog(); } }, "맨 끝에 이미지 추가"),
    delBtn,
    h("button", { type: "button", class: "btn ghost small", onclick: () => {
      if (!data.msgs.length || !confirm("로그를 전부 지울까요? (저장하기 전에는 원래대로 두려면 이 화면에서 취소하고 나가세요.)")) return;
      data.msgs = []; selected.clear(); shown = PAGE; touch(); drawAll();
    } }, "전체 삭제"));

  // 줄을 한 번에 PAGE개씩만 그리고, 아래로 내려가면 이어서 그린다.
  function renderRange(from, to) {
    const frag = document.createDocumentFragment();
    for (let i = from; i < to; i++) {
      const m = data.msgs[i];
      if (m.t === "scene") scCount++;
      frag.append(rowFor(m, i, scCount));
    }
    logBox.append(frag);
    rendered = to;
  }
  function updMore() {
    const left = data.msgs.length - rendered;
    moreEl.hidden = left <= 0;
    moreBtn.textContent = `나머지 ${left}줄 더 보기`;
  }
  function loadMore() {
    if (rendered >= data.msgs.length) return;
    renderRange(rendered, Math.min(data.msgs.length, rendered + PAGE));
    shown = rendered; updMore();
    if (io) requestAnimationFrame(() => { io.unobserve(moreEl); io.observe(moreEl); });
  }
  moreBtn.addEventListener("click", loadMore);
  const io = "IntersectionObserver" in window
    ? new IntersectionObserver((es) => {
      if (!form.isConnected) { io.disconnect(); return; }
      if (es.some((x) => x.isIntersecting)) loadMore();
    }, { rootMargin: "800px" })
    : null;
  io?.observe(moreEl);

  function drawCount() {
    countEl.textContent = `전체 ${data.msgs.length}줄 · 대사 ${data.msgs.filter((m) => m.t === "say").length}개 · 장면 ${data.msgs.filter((m) => m.t === "scene").length}개 · 음악 전환 ${data.msgs.filter((m) => m.t === "bgm").length}개 · 이미지 ${data.msgs.filter((m) => m.t === "image").length}개`;
    delBtn.textContent = `선택 삭제 (${selected.size})`; delBtn.disabled = !selected.size;
  }
  function drawLog() {
    bgmSel.length = 0; scCount = 0; rendered = 0;
    logBox.replaceChildren();
    const end = Math.min(data.msgs.length, Math.max(shown, editing + 1));
    renderRange(0, end);
    shown = Math.max(shown, end);
    if (!data.msgs.length) logBox.append(h("p", { class: "help" }, "아직 기록이 없습니다. 위에서 코코포리아 로그 파일을 가져오거나, ‘맨 끝에 대사 추가’로 직접 적어 보세요."));
    updMore(); drawCount();
    if (io) { io.unobserve(moreEl); io.observe(moreEl); }
  }
  function drawAll() { drawChars(); drawPlaylist(); drawLog(); drawThumb(); }

  /* ── 저장·임시 저장 ── */
  const collect = () => ({ ...data, system: f.sys.value.trim(), room: f.link.value.trim() }); // 저장·임시 저장용(복사 없이 얕게)
  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      const s = JSON.stringify({ at: Date.now(), form: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])), data: collect() });
      if (s.length < 4_000_000) lsSet(draftKey(r.id), s);
    }, 2500);
  }
  const saveBtn = h("button", { type: "button", class: "btn" }, "저장");
  saveBtn.addEventListener("click", () => {
    if (busy) { msg.textContent = "올리는 중인 파일이 있어요. 잠시만 기다려 주세요."; return; }
    if (!f.title.value.trim()) { f.title.focus(); msg.textContent = "제목을 입력해 주세요."; return; }
    const v = (k) => f[k].value.trim();
    runSave(saveBtn, msg, {
      id: r.id ?? undefined, section: "trpg", title: f.title.value, date: v("from"), tags: f.tags.value,
      category: v("series"),
      summary: packMeta({ sys: v("sys"), from: v("from"), to: v("to"), time: v("time"), kp: v("kp"), pl: v("pl"), link: v("link") }),
      cover: v("cover"), fields: "", body: "",
      data: JSON.stringify(collect()), visibility: vc.vis(), lockPassword: vc.lock(),
      sortOrder: Number.parseInt(sortInput.value, 10) || 0,
    }, "trpg", () => { dirty = false; clearTimeout(draftTimer); lsSet(draftKey(r.id), ""); });
  });

  const draftBar = h("div", { class: "te-draft", hidden: true });
  const saved = lsGet(draftKey(r.id));
  if (saved) {
    try {
      const dr = JSON.parse(saved);
      if (dr?.data?.msgs) {
        draftBar.hidden = false;
        draftBar.append(h("span", {}, `${new Date(dr.at).toLocaleString("ko-KR")}에 임시 저장된 편집이 있어요.`),
          h("button", { type: "button", class: "btn small", onclick: () => {
            Object.entries(dr.form || {}).forEach(([k, v]) => { if (f[k]) f[k].value = v; });
            data = parseTrpg({ data: JSON.stringify(dr.data) }) || data;
            if (!data.chars.SYSTEM) data.chars.SYSTEM = { img: "", color: "" };
            Object.keys(data.chars).forEach((n) => keep.add(n)); // 임시 저장에 있던 인물은 그대로 둔다
            selected.clear(); editing = -1; shown = PAGE; draftBar.hidden = true; dirty = true; drawAll();
          } }, "불러오기"),
          h("button", { type: "button", class: "btn ghost small", onclick: () => { lsSet(draftKey(r.id), ""); draftBar.hidden = true; } }, "버리기"));
      }
    } catch { lsSet(draftKey(r.id), ""); }
  }

  const bottomSave = h("button", { type: "button", class: "btn", onclick: () => saveBtn.click() }, "저장");
  const sec = (title, ...kids) => h("section", { class: "te-sec" }, h("h3", {}, title), ...kids);
  const form = h("div", { class: "editor te" },
    h("div", { class: "editbar" },
      h("span", { class: "editbar-label" }, h("b", {}, e.title ? "TRPG 세션 수정" : "새 TRPG 세션")),
      saveBtn, h("a", { class: "btn ghost", href: cancelHref, onclick: (ev) => { if (dirty && !confirm("저장하지 않은 변경이 있습니다. 나갈까요?\n(임시 저장은 남아 있어 다음에 불러올 수 있습니다.)")) ev.preventDefault(); } }, "취소"),
      removeButton(e, r.id, msg), status),
    msg, draftBar,
    sec("세션 정보",
      h("div", { class: "grid2" }, h("label", {}, "제목", f.title), h("label", {}, "시리즈", f.series, sysList)),
      h("div", { class: "grid2" }, h("label", {}, "사용 룰", f.sys), h("label", {}, "태그", f.tags)),
      h("div", { class: "grid3" }, h("label", {}, "플레이 시작일", f.from), h("label", {}, "플레이 종료일", f.to), h("label", {}, "플레이타임", f.time)),
      h("div", { class: "grid2" }, h("label", {}, "KPC", f.kp), h("label", {}, "PC", f.pl)),
      h("label", {}, "세션 링크", f.link),
      h("div", { class: "help", style: "margin:0 0 .3rem" }, "썸네일 (시리즈 페이지의 카드와 로그 맨 위에 보입니다)"),
      h("div", { class: "te-row" }, thumb, f.cover),
      vc.node,
      h("label", {}, "정렬 순서", sortInput, h("div", { class: "help" }, "번호는 날짜순으로 자동으로 매겨집니다. 특별히 필요할 때만 쓰세요."))),
    sec("로그 가져오기", drop, importInfo),
    sec("등장인물 · 스탠딩 이미지", h("p", { class: "help" }, "이름을 바꾸면 로그 전체에 반영됩니다. 같은 사람의 다른 이름(예: 디트리히 / 디트리히 슈바르츠)을 같은 이름으로 바꾸면 하나로 합쳐집니다. 이미지 칸을 누르면 컴퓨터에서 올리기 · 깃헙에서 선택하기 · 주소 직접 넣기 중에서 고를 수 있어요. 이미지는 위쪽이 보이도록 정사각형으로 잘립니다. 특정 대사에서만 다른 그림을 쓰고 싶으면 로그 줄 맨 앞의 작은 그림 칸을 누르세요."), charBox,
      h("div", { class: "te-row" }, h("button", { type: "button", class: "btn ghost small", onclick: addChar }, "＋ 인물 추가"))),
    sec("음악 재생목록", plBox, plBtns),
    sec("로그 줄 다듬기", h("p", { class: "help" }, "줄을 눌러 내용을 고치고, 오른쪽 단추로 대사·장면·음악 바꾸기·이미지·핸드아웃을 넣거나 순서를 바꿉니다. ‘＋대사’는 그 줄 아래에 새 대사를 넣고(발화자와 탭은 앞 대사를 따라가요), 줄 앞의 그림 칸·이름·탭(메인/정보/잡담)으로 언제든 바꿀 수 있습니다. 그림 칸이 흐리면 인물의 기본 스탠딩, 또렷하면 그 대사만의 스탠딩이에요. ‘＋음악’은 장면이 아니어도 그 줄부터 곡을 바꿔 줍니다. 줄이 많으면 먼저 일부만 보이고, 아래로 내려가면 이어서 나타납니다."), listTop, logBox, moreEl, countEl),
    h("div", { class: "bar-actions" }, bottomSave));

  setRight("trpgedit", form);
  drawAll();
  window.addEventListener("beforeunload", function guard(ev) {
    if (!form.isConnected) { window.removeEventListener("beforeunload", guard); return; }
    if (dirty) { ev.preventDefault(); ev.returnValue = ""; }
  });
}
