// 맨 처음 화면(인트로): 클립으로 끼운 대문 사진, 두 사람의 이름 카드, 디데이.
// 오너는 "대문 꾸미기"로 사진·그라데이션·크롭·글자·시작일·저작권 표기를 고칠 수 있다.
import { h, imgUrl } from "./util.js";

export const HOME_DEFAULT = {
  img: "assets/gallery/cms/5.jpg", x: 50, y: 34, zoom: 100,
  tint: "#121115", power: 55, side: "bottom", pos: "br",
  kicker: "PRIVATE ARCHIVE", title: "DKade", sub: "Dietrich Schwartz × Katia Feltroof", since: "ARCHIVE SINCE 2026",
  credit: "Commission: ⓒ _m_s_u_l",
  tsize: 70, ssize: 100,
  start: "2026-05-31", clip: true,
};

const SIDES = { bottom: "to top", top: "to bottom", left: "to right", right: "to left" };
const SIDE_KO = { bottom: "아래", top: "위", left: "왼쪽", right: "오른쪽", none: "없음" };
const POS_KO = { br: "오른쪽 아래", bl: "왼쪽 아래", tr: "오른쪽 위", tl: "왼쪽 위", c: "가운데" };
const CLIP_SRC = "assets/clip.webp?v=2";

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const merge = (saved) => {
  const s = saved && typeof saved === "object" ? saved : {};
  const out = { ...HOME_DEFAULT };
  for (const k of Object.keys(HOME_DEFAULT)) if (s[k] !== undefined && s[k] !== null) out[k] = s[k];
  out.x = num(out.x, 0, 100, 50); out.y = num(out.y, 0, 100, 34); out.zoom = num(out.zoom, 100, 300, 100);
  out.power = num(out.power, 0, 100, 55);
  out.tsize = num(out.tsize, 30, 150, 70); out.ssize = num(out.ssize, 60, 160, 100);
  out.clip = out.clip !== false;
  if (!/^#[0-9a-f]{6}$/i.test(out.tint)) out.tint = HOME_DEFAULT.tint;
  return out;
};

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

// 시작일을 1일째로 센다 (2026-05-31 → 2026-12-07 은 D+191).
export function dday(start, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(start || ""));
  if (!m) return null;
  const a = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const n = Math.round((b - a) / 86400000) + 1;
  return n >= 1 ? `D + ${n}` : `D - ${1 - n}`;
}

const sinceText = (start) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(start || ""));
  return m ? `SINCE ${m[1].slice(2)}. ${m[2]}. ${m[3]}` : "";
};

const latin = (t) => (String(t || "").match(/[A-Za-z][A-Za-z.'’ \-]*[A-Za-z.]/g) || []).join(" ").trim();

export function buildIntro({ loadList, home, owner, save, upload, toast }) {
  let saved = merge(home);
  let cfg = { ...saved };

  /* ── 대문 사진 ── */
  const img = h("img", { alt: "", loading: "eager", decoding: "async" });
  const shade = h("span", { class: "intro-shade" });
  const kicker = h("p"), title = h("h1"), sub = h("strong"), since = h("small");
  const copy = h("div", { class: "intro-copy" }, kicker, title, sub, since);
  const hero = h("header", { class: "intro-hero" }, img, shade, copy);
  // 저작권 표기는 사진 위가 아니라 사진 틀의 맨 윗부분(사진 바깥 여백)에 둔다.
  const credit = h("p", { class: "intro-credit" });
  const clip = h("img", { class: "intro-clip", src: CLIP_SRC, alt: "", "aria-hidden": "true",
    onerror: (ev) => ev.target.remove() });
  const frame = h("figure", { class: "intro-frame" }, credit, hero, clip);
  const ddayBig = h("div", { class: "intro-dday-n" });
  const ddaySince = h("div", { class: "intro-dday-s" });
  const ddayBox = h("div", { class: "intro-dday", "aria-live": "polite" }, ddayBig, ddaySince);

  const apply = () => {
    const src = imgUrl(cfg.img);
    if (src) { if (img.getAttribute("src") !== src) img.src = src; img.hidden = false; } else img.hidden = true;
    img.style.objectPosition = `${cfg.x}% ${cfg.y}%`;
    img.style.transformOrigin = `${cfg.x}% ${cfg.y}%`;
    img.style.transform = cfg.zoom > 100 ? `scale(${cfg.zoom / 100})` : "";
    const a = cfg.power / 100;
    shade.style.background = cfg.side in SIDES
      ? `linear-gradient(${SIDES[cfg.side]}, ${rgba(cfg.tint, (a * 0.95).toFixed(3))} 0%, ${rgba(cfg.tint, (a * 0.4).toFixed(3))} 42%, ${rgba(cfg.tint, 0)} 80%)`
      : "none";
    copy.className = `intro-copy pos-${cfg.pos in POS_KO ? cfg.pos : "br"}`;
    copy.style.setProperty("--ts", String(cfg.tsize / 100));
    copy.style.setProperty("--ss", String(cfg.ssize / 100));
    kicker.textContent = cfg.kicker; kicker.hidden = !cfg.kicker;
    title.textContent = cfg.title; title.hidden = !cfg.title;
    sub.textContent = cfg.sub; sub.hidden = !cfg.sub;
    since.textContent = cfg.since; since.hidden = !cfg.since;
    credit.textContent = cfg.credit || ""; credit.hidden = !cfg.credit;
    clip.hidden = !cfg.clip;
    const d = dday(cfg.start);
    ddayBox.hidden = !d;
    ddayBig.textContent = d || "";
    ddaySince.textContent = sinceText(cfg.start);
  };
  apply();

  /* ── 두 사람의 이름 카드 ── */
  const pair = h("div", { class: "intro-pair" });
  const card = (c) => h("a", { class: "intro-card", href: `#/s/characters/${c.id}` },
    h("strong", {}, latin(c.title) || c.title),
    c.summary ? h("span", {}, c.summary) : "");
  loadList("characters").then((list) => {
    pair.replaceChildren(...list.slice(0, 2).map(card));
    if (!list.length) pair.remove();
  }).catch(() => pair.remove());

  const root = h("div", { class: "intro" });

  /* ── 오너: 대문 꾸미기 ── */
  if (owner) {
    const panel = h("div", { class: "intro-edit", hidden: true });
    const toggle = h("button", { class: "btn ghost small", type: "button" }, "대문 꾸미기");
    toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      toggle.textContent = panel.hidden ? "대문 꾸미기" : "꾸미기 닫기";
    });

    const dirty = h("span", { class: "state" }, "저장된 상태");
    const touch = () => {
      apply();
      const d = JSON.stringify(cfg) !== JSON.stringify(saved);
      dirty.textContent = d ? "● 저장 안 됨" : "저장된 상태";
      dirty.classList.toggle("dirty", d);
    };

    const row = (label, ...ctl) => h("label", { class: "ie-row" }, h("span", {}, label), h("div", {}, ...ctl));
    const slider = (label, key, min, max, step = 1, unit = "") => {
      const val = h("em", {}, `${cfg[key]}${unit}`);
      const input = h("input", { type: "range", min, max, step, value: String(cfg[key]) });
      input.addEventListener("input", () => { cfg[key] = Number(input.value); val.textContent = `${cfg[key]}${unit}`; touch(); });
      input.dataset.key = key;
      return row(label, input, val);
    };
    const text = (label, key, ph) => {
      const input = h("input", { type: "text", class: "ie", value: cfg[key], maxlength: 80, placeholder: ph || "" });
      input.addEventListener("input", () => { cfg[key] = input.value; touch(); });
      input.dataset.key = key;
      return row(label, input);
    };
    const select = (label, key, map) => {
      const sel = h("select", { class: "ie" }, Object.entries(map).map(([v, t]) => h("option", { value: v }, t)));
      sel.value = cfg[key];
      sel.addEventListener("change", () => { cfg[key] = sel.value; touch(); });
      sel.dataset.key = key;
      return row(label, sel);
    };

    const file = h("input", { type: "file", accept: "image/*", hidden: true });
    const upBtn = h("button", { class: "btn small", type: "button", onclick: () => file.click() }, "사진 올리기");
    file.addEventListener("change", async () => {
      const f = file.files[0]; file.value = "";
      if (!f) return;
      upBtn.disabled = true; upBtn.textContent = "올리는 중…";
      try { const r = await upload(f); cfg.img = r.url; touch(); } catch (e) { toast(e.message || "업로드에 실패했습니다."); }
      upBtn.disabled = false; upBtn.textContent = "사진 올리기";
    });
    const tint = h("input", { type: "color", value: cfg.tint, "aria-label": "그라데이션 색" });
    tint.addEventListener("input", () => { cfg.tint = tint.value; touch(); });
    tint.dataset.key = "tint";
    const clipBox = h("input", { type: "checkbox", checked: cfg.clip });
    clipBox.addEventListener("change", () => { cfg.clip = clipBox.checked; touch(); });
    clipBox.dataset.key = "clip";
    const start = h("input", { type: "date", class: "ie", value: cfg.start });
    start.addEventListener("input", () => { cfg.start = start.value; touch(); });
    start.dataset.key = "start";

    const unitOf = (k) => (["x", "y", "zoom", "power", "tsize", "ssize"].includes(k) ? "%" : "");
    const syncControls = () => {
      panel.querySelectorAll("[data-key]").forEach((el) => {
        const k = el.dataset.key;
        if (el.type === "checkbox") el.checked = cfg[k]; else el.value = cfg[k];
        if (el.type === "range") el.parentElement.querySelector("em").textContent = `${cfg[k]}${unitOf(k)}`;
      });
    };

    const msg = h("span", { class: "msg" });
    const saveBtn = h("button", { class: "btn", type: "button" }, "저장");
    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true; msg.textContent = "저장 중…";
      try { await save(JSON.stringify(cfg)); saved = { ...cfg }; msg.textContent = ""; touch(); toast("대문을 저장했습니다."); }
      catch (e) { msg.textContent = e.message || "저장하지 못했습니다."; }
      saveBtn.disabled = false;
    });
    const undo = h("button", { class: "btn ghost", type: "button", onclick: () => { cfg = { ...saved }; syncControls(); touch(); } }, "되돌리기");
    const reset = h("button", { class: "btn ghost", type: "button", onclick: () => {
      cfg = { ...HOME_DEFAULT, start: cfg.start }; syncControls(); touch();
    } }, "기본 모습으로");

    panel.append(
      h("div", { class: "ie-grid" },
        row("사진", upBtn, file, h("span", { class: "ie-hint" }, "원본 그대로 올라갑니다")),
        slider("가로 위치", "x", 0, 100, 1, "%"),
        slider("세로 위치", "y", 0, 100, 1, "%"),
        slider("확대", "zoom", 100, 300, 1, "%"),
        row("그라데이션 색", tint),
        slider("그라데이션 강도", "power", 0, 100, 1, "%"),
        select("그라데이션 방향", "side", SIDE_KO),
        select("글자 위치", "pos", POS_KO),
        slider("큰 제목 크기", "tsize", 30, 150, 1, "%"),
        slider("나머지 글자 크기", "ssize", 60, 160, 1, "%"),
        text("작은 글씨 (위)", "kicker"),
        text("큰 제목", "title"),
        text("부제", "sub"),
        text("작은 글씨 (아래)", "since"),
        text("저작권 표기", "credit", "예: Commission: ⓒ 작가명 (비우면 표시 안 함)"),
        row("클립", clipBox, h("span", { class: "ie-hint" }, "사진에 클립 끼우기")),
        row("디데이 시작일", start, h("span", { class: "ie-hint" }, "시작일을 1일째로 셉니다"))),
      h("div", { class: "intro-edit-actions" }, saveBtn, undo, reset, dirty, msg));

    root.append(h("div", { class: "intro-ownerbar" }, toggle), panel);
  }

  root.append(h("div", { class: "intro-top" }, frame), pair, ddayBox);
  return root;
}
