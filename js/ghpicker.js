// 미디어 고르기: [컴퓨터에서 올리기] [깃헙에서 선택하기] [주소 직접 넣기] 메뉴와,
// 깃헙 저장소(dekade-backup)의 media/ 폴더에서 이미지·음악을 고르는 창.
import { h, MEDIA_REPO, mediaUrl } from "./util.js";

const KINDS = {
  image: { re: /\.(png|jpe?g|webp|gif|avif)$/i, word: "이미지", unit: "장", start: "media" },
  audio: { re: /\.(mp3|m4a|ogg|wav|flac|aac)$/i, word: "음악", unit: "곡", start: "media/music" },
};
const CKEY = "dk_media_tree_v2_";
const TTL = 5 * 60 * 1000;

// 마지막으로 열어 둔 폴더. 같은 수정 화면에서 또 고를 때 그 폴더에서 바로 시작한다.
// 저장·취소 등으로 화면이 바뀌면(주소의 # 부분이 바뀌면) 잊어버린다.
const memDir = { image: "", audio: "" };
addEventListener("hashchange", () => { memDir.image = ""; memDir.audio = ""; });

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  document.head.append(h("style", {}, `
.gp-menu{position:fixed;z-index:1100;min-width:15rem;background:#efece3;color:#111;box-shadow:0 8px 28px rgba(0,0,0,.45);padding:.25rem}
.gp-menu .gp-mi{display:block;width:100%;text-align:left;background:none;border:0;border-radius:0;color:#111;padding:.55rem .7rem;cursor:pointer;font:inherit}
.gp-menu .gp-mi b{display:block;font-weight:700;font-size:.92rem}
.gp-menu .gp-mi small{display:block;opacity:.6;font-size:.74rem;margin-top:.1rem}
.gp-menu .gp-mi:hover,.gp-menu .gp-mi:focus-visible{background:#111;color:#efece3;outline:0}
.gp{position:fixed;inset:0;z-index:1200;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center}
.gp-panel{width:min(940px,96vw);height:min(82vh,740px);background:#efece3;color:#111;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.5)}
.gp-head{background:#111;color:#efece3;display:flex;align-items:center;gap:.8rem;padding:.55rem .9rem;font-family:"Special Elite",monospace;letter-spacing:.08em}
.gp-head span{opacity:.6;font-size:.8rem;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gp-head button{background:none;border:0;color:#efece3;cursor:pointer;font:inherit;font-size:.82rem;padding:.2rem .4rem}
.gp-bar{display:flex;gap:.6rem;align-items:center;padding:.6rem .9rem;flex-wrap:wrap}
.gp-crumb{flex:1;min-width:10rem;display:flex;flex-wrap:wrap;gap:.1rem;align-items:center;font-size:.86rem}
.gp-crumb button{background:none;border:0;cursor:pointer;font:inherit;padding:.15rem .25rem;color:#111;text-decoration:underline;text-underline-offset:3px}
.gp-crumb i{opacity:.4;font-style:normal}
.gp-q{padding:.4rem .6rem;background:#dcd8cc;border:0;border-radius:0;color:#111;font:inherit;width:12rem;max-width:100%}
.gp-grid{flex:1;overflow:auto;padding:.4rem .9rem .9rem;display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:10px;align-content:start}
.gp-grid.aud{grid-template-columns:1fr;gap:4px}
.gp-note{grid-column:1/-1;padding:1.2rem .2rem;line-height:1.7;font-size:.92rem}
.gp-dir,.gp-img{background:#dcd8cc;border:0;border-radius:0;padding:0;cursor:pointer;text-align:left;font:inherit;color:#111;display:block;position:relative}
.gp-dir{aspect-ratio:1;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:.3rem;font-size:.86rem;padding:.4rem;text-align:center;word-break:break-all}
.gp-grid.aud .gp-dir{aspect-ratio:auto;flex-direction:row;justify-content:flex-start;padding:.6rem .8rem}
.gp-dir small{opacity:.55}
.gp-img img{display:block;width:100%;aspect-ratio:1;object-fit:cover;background:#c9c5b8}
.gp-img span{display:block;font-size:.72rem;padding:.3rem .4rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gp-img.on{box-shadow:0 0 0 3px #c9a227}
.gp-img i{position:absolute;top:4px;right:4px;min-width:1.4rem;height:1.4rem;line-height:1.4rem;text-align:center;background:#c9a227;color:#111;font-style:normal;font-size:.76rem;font-weight:700}
.gp-img.wait img{opacity:.25}
.gp-img.aud{display:flex;align-items:center;gap:.6rem;padding:.35rem .5rem}
.gp-img.aud .pv{flex:none;width:2rem;height:2rem;border:0;border-radius:0;background:#111;color:#efece3;cursor:pointer;font:inherit;font-size:.8rem}
.gp-img.aud span{flex:1;font-size:.86rem;padding:0}
.gp-img.aud i{position:static;flex:none}
.gp-dir:hover,.gp-img:hover{background:#cfcabc}
.gp-foot{display:flex;align-items:center;gap:.8rem;padding:.6rem .9rem;background:#dcd8cc;flex-wrap:wrap}
.gp-sel{flex:1;min-width:8rem;font-size:.8rem;word-break:break-all}
@media(max-width:640px){.gp-panel{width:100vw;height:100vh}}
`));
}

/** 미디어 경로 목록(kind: image | audio). 5분 동안 브라우저에 기억해 둔다. */
export async function loadMediaList(force = false, kind = "image") {
  const K = KINDS[kind] || KINDS.image;
  const key = CKEY + kind;
  if (!force) {
    try {
      const c = JSON.parse(sessionStorage.getItem(key) || "null");
      if (c && Date.now() - c.at < TTL) return c.files;
    } catch { /* 저장된 목록 없음 */ }
  }
  const { owner, repo, branch } = MEDIA_REPO;
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`, { headers: { Accept: "application/vnd.github+json" } });
  } catch { throw new Error("GitHub에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요."); }
  if (res.status === 403 || res.status === 429) throw new Error("GitHub 조회 한도(시간당 60회)에 걸렸어요. 잠시 뒤에 다시 열어 주세요.");
  if (!res.ok) throw new Error(`GitHub에서 목록을 받지 못했습니다. (${res.status})`);
  const j = await res.json();
  const files = (j.tree || [])
    .filter((t) => t.type === "blob" && t.path.startsWith("media/") && K.re.test(t.path))
    .map((t) => t.path)
    .sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), files })); } catch { /* 저장 불가 */ }
  return files;
}

/**
 * 깃헙 media/ 에서 이미지(또는 음악)를 고른다.
 * 한 개 모드: 고른 경로(media/…) 문자열, 여러 개 모드(multi): 경로 배열. 닫으면 null.
 * 같은 수정 화면에서 이미 한 번 열었다면 그때 보던 폴더에서, 처음이면 start 폴더에서 시작한다.
 */
export function pickFromGithub({ start, multi = false, kind = "image" } = {}) {
  injectCss();
  const K = KINDS[kind] || KINDS.image;
  const isAud = kind === "audio";
  return new Promise((resolve) => {
    let files = [], cwd = "media", q = "", err = "", loading = true;
    const picked = [];
    const startDir = String(start || K.start).replace(/\/+$/, "");
    let pv = null; // 미리듣기

    const stopPv = () => { if (pv) { pv.audio.pause(); pv.btn.textContent = "▶"; pv = null; } };
    const finish = (v) => {
      stopPv();
      document.removeEventListener("keydown", onKey); wrap.remove();
      if (!loading && !err) memDir[kind] = cwd; // 고르든 닫든, 마지막에 보던 폴더를 기억
      resolve(v);
    };
    const done = () => finish(multi ? picked.slice() : picked[0]);
    const onKey = (ev) => { if (ev.key === "Escape") finish(null); };

    const crumb = h("div", { class: "gp-crumb" });
    const grid = h("div", { class: "gp-grid" + (isAud ? " aud" : "") });
    const selEl = h("span", { class: "gp-sel" });
    const ok = h("button", { type: "button", class: "btn small", disabled: true, onclick: () => picked.length && done() }, "정하기");
    const search = h("input", { type: "search", class: "gp-q", placeholder: "파일 이름 검색", "aria-label": "파일 이름 검색" });
    search.addEventListener("input", () => { q = search.value.trim().toLowerCase(); draw(); });

    const hasUnder = (dir) => files.some((p) => p.startsWith(`${dir}/`));
    const sync = () => {
      grid.querySelectorAll(".gp-img").forEach((b) => {
        const k = picked.indexOf(b.dataset.p);
        b.classList.toggle("on", k >= 0);
        const badge = b.querySelector("i");
        if (multi && k >= 0) { if (badge) badge.textContent = String(k + 1); else b.append(h("i", {}, String(k + 1))); } else badge?.remove();
      });
      ok.disabled = !picked.length;
      ok.textContent = multi ? (picked.length ? `${picked.length}${K.unit} 넣기` : "정하기") : `이 ${K.word}으로 정하기`.replace("이미지으로", "이미지로").replace("음악으로", "음악으로");
      selEl.textContent = !picked.length
        ? (multi ? `여러 ${K.unit === "장" ? "장" : "곡"}을 눌러 고른 뒤 ‘넣기’를 누르세요. 누른 순서대로 들어갑니다.` : `${K.word}을 눌러 고르세요. (두 번 누르면 바로 정해져요)`)
        : (multi ? `${picked.length}${K.unit} 선택됨` : picked[0]);
    };
    const toggle = (p) => {
      if (multi) { const k = picked.indexOf(p); if (k >= 0) picked.splice(k, 1); else picked.push(p); }
      else { picked.length = 0; picked.push(p); }
      sync();
    };

    const fileTile = (p) => {
      const name = p.slice(p.lastIndexOf("/") + 1);
      if (isAud) {
        const btn = h("button", { type: "button", class: "pv", title: "미리 듣기", "aria-label": "미리 듣기" }, "▶");
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (pv && pv.btn === btn) { stopPv(); return; }
          stopPv();
          const a = new Audio(mediaUrl(p));
          a.addEventListener("ended", stopPv);
          a.addEventListener("error", () => { stopPv(); btn.title = "아직 사이트에 반영되지 않았을 수 있어요. 1~2분 뒤 새로고침해 보세요."; });
          pv = { audio: a, btn }; btn.textContent = "■";
          a.play().catch(stopPv);
        });
        const b = h("div", { class: "gp-img aud", role: "button", tabindex: "0", title: p, "data-p": p }, btn, h("span", {}, name));
        b.addEventListener("click", () => toggle(p));
        b.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(p); } });
        if (!multi) b.addEventListener("dblclick", () => { picked.length = 0; picked.push(p); done(); });
        return b;
      }
      const im = h("img", { src: mediaUrl(p), alt: "", loading: "lazy", decoding: "async" });
      const b = h("button", { type: "button", class: "gp-img", title: p, "data-p": p, onclick: () => toggle(p) }, im, h("span", {}, name));
      if (!multi) b.addEventListener("dblclick", () => { picked.length = 0; picked.push(p); done(); });
      im.addEventListener("error", () => { b.classList.add("wait"); b.title = `${p}\n(아직 사이트에 반영되지 않았을 수 있어요. 1~2분 뒤 새로고침해 보세요.)`; });
      return b;
    };

    function draw() {
      const parts = cwd.split("/");
      crumb.replaceChildren(...parts.flatMap((seg, i) => {
        const path = parts.slice(0, i + 1).join("/");
        const b = h("button", { type: "button", onclick: () => { cwd = path; q = ""; search.value = ""; draw(); } }, seg);
        return i ? [h("i", {}, "›"), b] : [b];
      }));
      grid.replaceChildren();
      if (loading) { grid.append(h("p", { class: "gp-note" }, "불러오는 중…")); return; }
      if (err) { grid.append(h("p", { class: "gp-note" }, err)); return; }
      if (!files.length) {
        grid.append(h("p", { class: "gp-note" }, `아직 ${K.word}이 없어요. dekade-backup 폴더의 ${isAud ? "media/music/" : "media/"} 안에 파일을 넣고 push한 뒤 ‘새로고침’을 눌러 주세요. (사이트에 반영되기까지 1~2분 걸려요)`));
        return;
      }
      if (q) {
        const hit = files.filter((p) => p.toLowerCase().includes(q)).slice(0, 300);
        if (!hit.length) grid.append(h("p", { class: "gp-note" }, "검색 결과가 없어요."));
        grid.append(...hit.map(fileTile));
        sync();
        return;
      }
      const prefix = `${cwd}/`;
      const dirs = new Map(), here = [];
      for (const p of files) {
        if (!p.startsWith(prefix)) continue;
        const rest = p.slice(prefix.length);
        const k = rest.indexOf("/");
        if (k < 0) here.push(p); else dirs.set(rest.slice(0, k), (dirs.get(rest.slice(0, k)) || 0) + 1);
      }
      for (const [name, n] of dirs) {
        grid.append(h("button", { type: "button", class: "gp-dir", onclick: () => { cwd = `${cwd}/${name}`; draw(); } }, h("b", {}, `▸ ${name}`), h("small", {}, `${n}${K.unit}`)));
      }
      grid.append(...here.map(fileTile));
      if (!dirs.size && !here.length) grid.append(h("p", { class: "gp-note" }, `이 폴더에는 아직 ${K.word}이 없어요.`));
      sync();
    }

    async function load(force) {
      loading = true; err = ""; draw();
      try {
        files = await loadMediaList(force, kind);
        // 이 수정 화면에서 마지막에 보던 폴더가 있으면 거기서, 없으면 start 폴더에서. 비어 있으면 가까운 위쪽 폴더로.
        let d = memDir[kind] || startDir;
        while (d.includes("/") && !hasUnder(d)) d = d.slice(0, d.lastIndexOf("/"));
        cwd = d.startsWith("media") ? d : "media";
      } catch (e) { err = e.message || "목록을 받지 못했습니다."; }
      loading = false; draw();
    }

    const wrap = h("div", { class: "gp", role: "dialog", "aria-label": `깃헙에서 ${K.word} 선택`, onclick: (ev) => { if (ev.target === wrap) finish(null); } },
      h("div", { class: "gp-panel" },
        h("div", { class: "gp-head" }, h("b", {}, isAud ? "MUSIC" : "MEDIA"), h("span", {}, `${MEDIA_REPO.owner}/${MEDIA_REPO.repo} · media`),
          h("button", { type: "button", onclick: () => load(true) }, "새로고침"), h("button", { type: "button", onclick: () => finish(null) }, "닫기 ✕")),
        h("div", { class: "gp-bar" }, crumb, search),
        grid,
        h("div", { class: "gp-foot" }, selEl, ok, h("button", { type: "button", class: "btn ghost small", onclick: () => finish(null) }, "취소"))));
    document.addEventListener("keydown", onKey);
    document.body.append(wrap);
    sync();
    load(false);
  });
}

// '컴퓨터에서 올리기'가 파일 선택 창을 열 때 imgsource.js 가 다시 가로채지 않도록 알려 주는 표시.
let plain = false;
export const isPlainNow = () => plain;

/**
 * 이미지·음악 칸을 눌렀을 때 뜨는 작은 메뉴.
 * anchor: 메뉴를 붙일 요소(또는 getBoundingClientRect 를 가진 객체). multi: 여러 개를 고를 수 있는지. kind: image | audio.
 */
export function imageMenu(anchor, { has = false, multi = false, start, kind = "image", onUpload, onPick, onUrl, onClear }) {
  injectCss();
  const K = KINDS[kind] || KINDS.image;
  document.querySelector(".gp-menu")?.remove();
  const close = () => { menu.remove(); document.removeEventListener("click", outside, true); document.removeEventListener("keydown", onKey); };
  const outside = (ev) => { if (!menu.contains(ev.target)) close(); };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };
  const item = (label, sub, fn) => h("button", { type: "button", class: "gp-mi", role: "menuitem", onclick: () => { close(); fn(); } }, h("b", {}, label), sub ? h("small", {}, sub) : "");
  const menu = h("div", { class: "gp-menu", role: "menu" },
    item("컴퓨터에서 올리기", "나루에 올려요 (시간당 올리기 한도가 있어요)", () => { plain = true; try { onUpload(); } finally { setTimeout(() => { plain = false; }, 50); } }),
    item("깃헙에서 선택하기", `dekade-backup 의 media 폴더에서 ${multi ? "여러 " + (kind === "audio" ? "곡을" : "장을") + " " : ""}골라요`, async () => {
      const p = await pickFromGithub({ start, multi, kind });
      if (p && (!Array.isArray(p) || p.length)) onPick(p);
    }),
    item("주소 직접 넣기", "https://… 또는 media/… 경로", onUrl),
    has ? item(`${K.word} 빼기`, "", onClear) : "");
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - mw - 8))}px`;
  menu.style.top = `${r.bottom + mh + 8 > innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4}px`;
  setTimeout(() => { document.addEventListener("click", outside, true); document.addEventListener("keydown", onKey); }, 0);
  menu.querySelector(".gp-mi")?.focus();
}
