// 미디어 보관: 나루 서버에 올라간 이미지·GIF·음악·영상을 깃헙 media 폴더에도 저장하고, 나중에 사이트가 깃헙 쪽 파일을 쓰게 한다.
// 전체 백업을 받을 때(또는 백업 창의 '미디어 보관' 단추) 아직 정하지 않은 나루 파일을 목록으로 보여 주고,
// 파일마다 '깃헙에 저장 / 나루에 그대로 / 보류'를 고른다. 저장 위치(폴더)와 파일 이름도 직접 정하고, 더 좋은 파일로 바꿀 수 있다.
// 폴더에 직접 쓰는 기능은 PC 의 Chrome·Edge 에서만 된다. (파일은 쓰기만 하고, 커밋·푸시는 직접 한다.)
// 설정(site_settings.mediamap) 모양: { map:{키:"media/…"}, keep:[키…], pending:{키:"media/…"} }
//  · 키 = 나루 주소에서 https://media.naru.pub/ 를 뺀 뒷부분
//  · pending = 저장은 했지만 아직 깃헙에 올라온 것을 확인하지 못한 것. 확인되면 map 으로 옮겨서 그때부터 사이트가 쓴다.
import { h, mediaUrl } from "./util.js";

const HOST = "https://media.naru.pub/";
const URL_RE = /https:\/\/media\.naru\.pub\/[^\s"'<>)\]\\]+/g;
const KINDS = [["image", /^(jpe?g|png|gif|webp|avif|bmp|svg)$/], ["audio", /^(mp3|m4a|aac|flac|ogg|opus|wav)$/], ["video", /^(mp4|webm|mov|m4v)$/]];
const KIND_KO = { image: "이미지", audio: "음악", video: "영상", file: "파일" };
const extOf = (s) => (/\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(s)?.[1] || "").toLowerCase();
const kindOf = (ext) => KINDS.find(([, re]) => re.test(ext))?.[0] || "file";
const keyOf = (u) => u.slice(HOST.length);
const okName = (n) => !!n && n.length <= 120 && !/[\\/:*?"<>|]/.test(n) && !/^\.+$/.test(n);
const sizeText = (n) => (!Number.isFinite(n) ? "" : n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
const supported = typeof window.showDirectoryPicker === "function";

/* ───────── 어디에 쓰였는지 찾기 ───────── */
export function scanMedia({ rows = [], settings = null, rpPosts = [], rpBoard = null }, secLabel = (s) => s) {
  const found = new Map();
  const add = (raw, where) => {
    const url = raw.replace(/[.,;:]+$/, "");
    const e = found.get(url) || { url, where: [] };
    if (!e.where.includes(where)) e.where.push(where);
    found.set(url, e);
  };
  const walk = (v, where) => {
    if (typeof v === "string") { for (const m of v.matchAll(URL_RE)) add(m[0], where); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, where));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => walk(x, where));
  };
  for (const r of rows) walk({ ...r, lock_hash: undefined }, `${secLabel(r.section)} · ${r.title}`);
  if (settings) walk({ ...settings, mediamap: undefined }, "사이트 설정");
  for (const p of rpPosts) walk(p?.img, "역극");
  walk(rpBoard, "역극 기본 사진");
  return [...found.values()];
}

/* ───────── 폴더 핸들 기억 (이 브라우저에만) ───────── */
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open("dk_media", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const kvGet = async (k) => {
  try { const db = await idb(); return await new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch { return null; }
};
const kvSet = async (k, v) => {
  try { const db = await idb(); await new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = res; t.onerror = res; }); } catch { /* 기억하지 못해도 동작한다 */ }
};

const dirAt = async (root, path, create) => {
  let d = root;
  for (const seg of path) d = await d.getDirectoryHandle(seg, { create });
  return d;
};
const exists = async (dir, name) => { try { await dir.getFileHandle(name); return true; } catch { return false; } };

// 폴더 안 숫자 이름(6.jpg, 07.png …)을 보고 다음 번호와 자릿수를 정한다.
async function numbering(dir) {
  let max = 0, width = 0;
  for await (const [name, hd] of dir.entries()) {
    const m = hd.kind === "file" && /^(\d+)\.[a-z0-9]+$/i.exec(name);
    if (!m) continue;
    max = Math.max(max, Number(m[1]));
    if (m[1].length > 1 && m[1].startsWith("0")) width = Math.max(width, m[1].length);
  }
  return { next: max + 1, width };
}

/* ───────── 폴더 고르기 (깃헙 media 폴더 안에서) ───────── */
function pickFolder(root, start, host) {
  return new Promise((resolve) => {
    let path = [...start];
    const layer = h("div", { class: "ms-pick" });
    const close = (v) => { layer.remove(); resolve(v); };
    const draw = async () => {
      let dir;
      try { dir = await dirAt(root, path, false); } catch { path = []; dir = root; }
      const subs = [];
      for await (const [name, hd] of dir.entries()) if (hd.kind === "directory" && name !== ".git") subs.push(name);
      subs.sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
      const nf = h("input", { type: "text", placeholder: "새 폴더 이름", maxlength: 60, "aria-label": "새 폴더 이름" });
      layer.replaceChildren(h("div", { class: "ms-pick-box" },
        h("div", { class: "ms-pick-path" }, `${root.name}/${path.join("/")}`),
        h("div", { class: "ms-pick-list" },
          path.length ? h("button", { type: "button", class: "ms-dir", onclick: () => { path.pop(); draw(); } }, "↰ 상위 폴더") : "",
          subs.map((n) => h("button", { type: "button", class: "ms-dir", onclick: () => { path.push(n); draw(); } }, `▸ ${n}`)),
          subs.length ? "" : h("p", { class: "ms-empty" }, "하위 폴더가 없어요.")),
        h("div", { class: "ms-pick-new" }, nf,
          h("button", { type: "button", class: "btn ghost small", onclick: async () => {
            const n = nf.value.trim();
            if (!okName(n)) return;
            await dir.getDirectoryHandle(n, { create: true });
            path.push(n); draw();
          } }, "새 폴더 만들기")),
        h("div", { class: "ms-pick-act" },
          h("button", { type: "button", class: "btn small", onclick: () => close(path) }, "이 폴더 선택"),
          h("button", { type: "button", class: "btn ghost small", onclick: () => close(null) }, "취소"))));
    };
    host.append(layer);
    draw();
  });
}

/* ───────── 깃헙에 올라온 것 확인: pending → map ───────── */
async function promote(cfg) {
  let moved = 0;
  for (const [key, path] of Object.entries(cfg.pending)) {
    try {
      const r = await fetch(mediaUrl(path), { method: "HEAD", cache: "no-store" });
      if (r.ok) { cfg.map[key] = path; delete cfg.pending[key]; moved++; }
    } catch { /* 아직 확인할 수 없다 */ }
  }
  return moved;
}

const normalize = (c) => {
  const o = c && typeof c === "object" ? c : {};
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? { ...v } : {});
  return { map: obj(o.map), keep: Array.isArray(o.keep) ? [...new Set(o.keep.filter((x) => typeof x === "string"))] : [], pending: obj(o.pending) };
};

/* ───────── 메인 창 ───────── */
// ctx: { sources, cfg, save(jsonText), toast, openDialog, secLabel, onlyIfNew }
// 돌려주는 값: 창을 열었으면 true
export async function openMediaSave(ctx) {
  const cfg = normalize(ctx.cfg);
  const moved = await promote(cfg);
  if (moved) { try { await ctx.save(JSON.stringify(cfg)); ctx.toast(`깃헙에 올라온 미디어 ${moved}개를 사이트에 적용했어요.`); } catch { /* 다음에 다시 시도 */ } }

  const known = new Set([...Object.keys(cfg.map), ...cfg.keep, ...Object.keys(cfg.pending)]);
  const items = scanMedia(ctx.sources, ctx.secLabel).filter((e) => !known.has(keyOf(e.url)));
  if (!items.length) {
    if (!ctx.onlyIfNew) {
      const waiting = Object.keys(cfg.pending).length;
      ctx.openDialog("미디어 보관", h("p", {}, "새로 정할 나루 미디어가 없어요."),
        waiting ? h("p", {}, `깃헙에 저장만 하고 아직 푸시를 확인하지 못한 파일이 ${waiting}개 있어요. GitHub Desktop에서 푸시한 뒤 이 창을 다시 열면 사이트에 적용돼요.`) : "");
    }
    return false;
  }

  const rows = items.map((e) => {
    const ext = extOf(e.url);
    const name = decodeURIComponent(e.url.split(/[?#]/)[0].split("/").pop() || "");
    return { ...e, key: keyOf(e.url), ext, kind: kindOf(ext), mode: "hold", name, path: [], checked: false, size: NaN, ctype: "", dim: "", repl: null, err: "", el: null };
  });

  let root = await kvGet("root");
  let rootOk = false;
  if (root) { try { rootOk = (await root.queryPermission({ mode: "readwrite" })) === "granted"; } catch { rootOk = false; } }
  let prefix = () => (root?.name === "media" ? "media/" : "");

  const msg = h("div", { class: "msg ms-msg", "aria-live": "polite" });
  const list = h("ul", { class: "ms-list" });
  const rootInfo = h("div", { class: "ms-root" });
  let close = () => {};

  const needRoot = async () => {
    if (!supported) { ctx.toast("폴더에 저장하는 기능은 PC의 Chrome이나 Edge에서만 돼요."); return false; }
    try {
      if (root && rootOk) return true;
      if (root) {
        if ((await root.requestPermission({ mode: "readwrite" })) === "granted") { rootOk = true; drawRoot(); return true; }
      }
      const hd = await window.showDirectoryPicker({ id: "dkade-media", mode: "readwrite" });
      root = hd; rootOk = true; await kvSet("root", hd); drawRoot();
      if (hd.name !== "media") ctx.toast("고른 폴더 이름이 media 가 아니에요. dekade-backup 안의 media 폴더가 맞는지 확인해 주세요.");
      return true;
    } catch { return false; }
  };
  function drawRoot() {
    rootInfo.replaceChildren(
      h("span", {}, "깃헙 media 폴더: ", h("b", {}, root ? `${root.name}${rootOk ? "" : " (권한 확인 필요)"}` : "연결 안 됨")),
      h("button", { type: "button", class: "btn ghost small", onclick: async () => {
        if (!supported) { ctx.toast("폴더에 저장하는 기능은 PC의 Chrome이나 Edge에서만 돼요."); return; }
        try { const hd = await window.showDirectoryPicker({ id: "dkade-media", mode: "readwrite" }); root = hd; rootOk = true; await kvSet("root", hd); drawRoot(); drawAll(); } catch { /* 취소 */ }
      } }, root ? "폴더 다시 고르기" : "폴더 연결"),
      supported ? "" : h("span", { class: "ms-warn" }, " 이 브라우저에서는 폴더에 저장할 수 없어요. (PC의 Chrome·Edge에서 열어 주세요)"));
  }

  const pathText = (r) => `${prefix()}${r.path.length ? r.path.join("/") + "/" : ""}`;
  const nameWithExt = (r) => (/\.[a-z0-9]{2,5}$/i.test(r.name) ? r.name : `${r.name}${r.ext ? "." + r.ext : ""}`);

  function preview(r) {
    if (r.kind === "image") return h("img", { src: r.url, alt: "", loading: "lazy", onload: (ev) => { r.dim = `${ev.target.naturalWidth}×${ev.target.naturalHeight}`; drawMeta(r); } });
    if (r.kind === "video") return h("video", { src: r.url, preload: "metadata", muted: true });
    return h("span", { class: "ms-ico" }, r.kind === "audio" ? "♪" : "FILE");
  }
  function drawMeta(r) {
    if (!r.el) return;
    const meta = r.el.querySelector(".ms-meta");
    meta.textContent = [KIND_KO[r.kind], r.ext.toUpperCase(), sizeText(r.size), r.dim].filter(Boolean).join(" · ");
  }
  function drawCmp(r) {
    const c = r.el.querySelector(".ms-cmp");
    if (!r.repl) { c.textContent = ""; return; }
    const f = r.repl.file;
    const smaller = Number.isFinite(r.size) && f.size < r.size * 0.9;
    c.textContent = `바꿀 파일: ${f.name} · ${sizeText(f.size)}${r.repl.dim ? ` · ${r.repl.dim}` : ""}${Number.isFinite(r.size) ? ` (나루 ${sizeText(r.size)})` : ""}${r.repl.inside ? " · 이미 깃헙 폴더 안에 있어요. 복사하지 않고 연결만 해요." : ""}`;
    c.classList.toggle("warn", smaller);
    if (smaller) c.textContent += " ※ 나루 파일보다 작아요";
  }

  function rowEl(r) {
    const ck = h("input", { type: "checkbox", "aria-label": "선택", onchange: () => { r.checked = ck.checked; } });
    ck.checked = r.checked;
    const mode = h("select", { class: "ms-mode", "aria-label": "처리 방법", onchange: () => { r.mode = mode.value; r.el.dataset.mode = r.mode; } },
      h("option", { value: "hold" }, "보류 (나중에 정하기)"), h("option", { value: "save" }, "깃헙에도 저장"), h("option", { value: "keep" }, "나루에 그대로"));
    mode.value = r.mode;
    const folder = h("button", { type: "button", class: "ms-folder", title: "저장 폴더 바꾸기", onclick: async () => {
      if (r.repl?.inside || !(await needRoot())) return;
      const p = await pickFolder(root, r.path, layerHost);
      if (p) { r.path = p; r.mode = "save"; mode.value = "save"; r.el.dataset.mode = "save"; folder.textContent = pathText(r); }
    } }, pathText(r));
    const name = h("input", { type: "text", class: "ms-name", value: r.name, maxlength: 120, "aria-label": "저장 이름", oninput: () => { r.name = name.value.trim(); if (r.mode === "hold") { r.mode = "save"; mode.value = "save"; r.el.dataset.mode = "save"; } } });
    const pick = h("button", { type: "button", class: "btn ghost small", onclick: async () => {
      if (!(await needRoot())) return;
      try {
        const [fh] = await window.showOpenFilePicker({ id: "dkade-replace", startIn: root });
        const file = await fh.getFile();
        const inside = await root.resolve(fh);
        r.repl = { file, inside: inside || null, dim: "" };
        if (r.kind === "image") {
          const u = URL.createObjectURL(file);
          const im = new Image();
          im.onload = () => { r.repl.dim = `${im.naturalWidth}×${im.naturalHeight}`; URL.revokeObjectURL(u); drawCmp(r); };
          im.src = u;
        }
        if (inside) { r.path = inside.slice(0, -1); r.name = inside.at(-1); name.value = r.name; name.disabled = true; }
        else { r.ext = extOf(file.name) || r.ext; if (!/\.[a-z0-9]{2,5}$/i.test(name.value)) name.value = `${name.value}.${r.ext}`; r.name = name.value.trim(); name.disabled = false; }
        r.mode = "save"; mode.value = "save"; r.el.dataset.mode = "save"; folder.textContent = pathText(r); drawCmp(r);
      } catch { /* 취소 */ }
    } }, "더 좋은 파일로 바꾸기");
    const where = r.where.length > 2 ? `${r.where.slice(0, 2).join(", ")} 외 ${r.where.length - 2}곳` : r.where.join(", ");
    const el = h("li", { class: "ms-row", "data-mode": r.mode },
      h("label", { class: "ms-ck" }, ck),
      h("div", { class: "ms-th" }, preview(r)),
      h("div", { class: "ms-info" }, h("div", { class: "ms-meta" }), h("div", { class: "ms-where" }, where), h("div", { class: "ms-cmp" })),
      h("div", { class: "ms-set" }, mode, h("div", { class: "ms-path" }, folder, name), pick),
      h("div", { class: "ms-err" }));
    r.el = el; r.ck = ck; r.modeSel = mode; r.nameIn = name; r.folderBtn = folder;
    return el;
  }

  const checked = () => rows.filter((r) => r.checked);
  const setMode = (v) => { for (const r of checked()) { r.mode = v; r.modeSel.value = v; r.el.dataset.mode = v; } };
  function drawAll() { rows.forEach((r) => { r.folderBtn.textContent = pathText(r); }); }

  const layerHost = h("div", { class: "ms-layers" });
  const allCk = h("input", { type: "checkbox", "aria-label": "전체 선택", onchange: () => rows.forEach((r) => { r.checked = allCk.checked; r.ck.checked = allCk.checked; }) });
  const prefixIn = h("input", { type: "text", class: "ms-prefix", placeholder: "이름 앞에 붙일 글자 (없어도 돼요)", maxlength: 40, "aria-label": "이름 접두어" });

  const bar = h("div", { class: "ms-bar" },
    h("label", { class: "ms-all" }, allCk, " 전체 선택"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => setMode("save") }, "선택 → 깃헙에도 저장"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => setMode("keep") }, "선택 → 나루에 그대로"),
    h("button", { type: "button", class: "btn ghost small", onclick: () => setMode("hold") }, "선택 → 보류"),
    h("button", { type: "button", class: "btn ghost small", onclick: async () => {
      const sel = checked().filter((r) => !r.repl?.inside);
      if (!sel.length) { msg.textContent = "먼저 항목을 체크해 주세요."; return; }
      if (!(await needRoot())) return;
      const p = await pickFolder(root, sel[0].path, layerHost);
      if (!p) return;
      sel.forEach((r) => { r.path = p; r.folderBtn.textContent = pathText(r); });
      setMode("save");
    } }, "선택 → 저장 폴더 지정"),
    h("button", { type: "button", class: "btn ghost small", onclick: async () => {
      const sel = checked().filter((r) => !r.repl?.inside);
      if (!sel.length) { msg.textContent = "먼저 항목을 체크해 주세요."; return; }
      if (!(await needRoot())) return;
      const counters = new Map();
      for (const r of sel) {
        const k = r.path.join("/");
        if (!counters.has(k)) { try { counters.set(k, await numbering(await dirAt(root, r.path, false))); } catch { counters.set(k, { next: 1, width: 0 }); } }
        const c = counters.get(k);
        r.name = `${prefixIn.value.trim()}${String(c.next++).padStart(c.width, "0")}.${r.ext || "bin"}`;
        r.nameIn.value = r.name;
      }
      setMode("save");
      msg.textContent = "폴더 안의 번호 다음부터 순서대로 이름을 붙였어요. 이름은 칸에서 직접 고칠 수 있어요.";
    } }, "선택 → 번호 이름 붙이기"),
    prefixIn);

  async function apply() {
    const todo = rows.filter((r) => r.mode === "save");
    const keeps = rows.filter((r) => r.mode === "keep");
    rows.forEach((r) => { r.err = ""; r.el.querySelector(".ms-err").textContent = ""; });
    if (todo.length) {
      if (!(await needRoot())) { msg.textContent = "저장하려면 깃헙 media 폴더를 연결해 주세요."; return; }
      const seen = new Set();
      let bad = 0;
      for (const r of todo) {
        let e = "";
        if (r.repl?.inside) { /* 이미 폴더 안: 이름 검사 생략 */ }
        else {
          const fin = nameWithExt(r);
          if (!okName(fin)) e = "이름에 쓸 수 없는 글자가 있거나 비어 있어요.";
          else {
            const id = `${r.path.join("/")}/${fin}`.toLowerCase();
            if (seen.has(id)) e = "같은 폴더에 같은 이름이 또 있어요.";
            seen.add(id);
            if (!e) { try { if (await exists(await dirAt(root, r.path, false), fin)) e = "그 폴더에 같은 이름의 파일이 이미 있어요."; } catch { /* 폴더가 없어졌다면 저장할 때 만든다 */ } }
          }
        }
        if (e) { r.err = e; r.el.querySelector(".ms-err").textContent = e; bad++; }
      }
      if (bad) { msg.textContent = `${bad}개 항목을 먼저 고쳐 주세요.`; return; }
    }
    let n = 0;
    for (const r of todo) {
      n++;
      msg.textContent = `저장 중… ${n}/${todo.length} · ${r.name}`;
      try {
        let rel;
        if (r.repl?.inside) rel = [...r.repl.inside];
        else {
          const fin = nameWithExt(r);
          const blob = r.repl ? r.repl.file : await (await fetch(r.url)).blob();
          const dir = await dirAt(root, r.path, true);
          const w = await (await dir.getFileHandle(fin, { create: true })).createWritable();
          await w.write(blob); await w.close();
          rel = [...r.path, fin];
        }
        cfg.pending[r.key] = prefix() + rel.join("/");
        r.done = true;
      } catch (err) {
        r.err = err?.message || "저장하지 못했어요."; r.el.querySelector(".ms-err").textContent = r.err;
      }
    }
    for (const r of keeps) if (!cfg.keep.includes(r.key)) cfg.keep.push(r.key);
    try { await ctx.save(JSON.stringify(cfg)); }
    catch (err) { msg.textContent = `저장한 파일은 폴더에 있지만 설정을 저장하지 못했어요: ${err?.message || ""}`; return; }
    const ok = todo.filter((r) => r.done).length;
    msg.textContent = ok
      ? `${ok}개를 media 폴더에 저장했어요. GitHub Desktop에서 커밋·푸시해 주세요. 푸시 뒤 다음 백업(또는 이 창)을 열면 사이트가 깃헙 파일을 쓰기 시작해요.${keeps.length ? ` 나루에 그대로 두기로 한 ${keeps.length}개는 다시 묻지 않아요.` : ""}`
      : `${keeps.length}개를 나루에 그대로 두기로 기록했어요.`;
    rows.filter((r) => r.done || r.mode === "keep").forEach((r) => r.el.classList.add("ms-done"));
  }

  rows.forEach((r) => list.append(rowEl(r)));
  const later = h("button", { type: "button", class: "btn ghost", onclick: () => close() }, "닫기 (보류한 것은 다음에 또 물어요)");
  const go = h("button", { type: "button", class: "btn", onclick: async () => { go.disabled = true; try { await apply(); } finally { go.disabled = false; } } }, "적용");
  close = ctx.openDialog("미디어 보관",
    h("p", { class: "ms-lead" }, `나루 서버에만 있는 파일 ${rows.length}개를 찾았어요. 깃헙 media 폴더에도 저장할 파일을 고르고, 저장 폴더와 이름을 정해 주세요. 정하지 않은 파일은 보류로 두면 돼요.`),
    rootInfo, bar, list, h("div", { class: "stack ms-act" }, go, later), msg, layerHost);
  document.getElementById("overlay")?.querySelector(".card")?.classList.add("ms-card");
  drawRoot();

  // 크기·종류는 천천히 채운다.
  (async () => {
    for (const r of rows) {
      if (!document.body.contains(r.el)) break;
      try {
        const res = await fetch(r.url, { method: "HEAD" });
        r.size = Number(res.headers.get("content-length"));
        r.ctype = res.headers.get("content-type") || "";
      } catch { /* 크기 없이 보여 준다 */ }
      drawMeta(r);
    }
  })();
  rows.forEach(drawMeta);
  return true;
}
