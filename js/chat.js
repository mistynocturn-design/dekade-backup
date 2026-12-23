// Archive 대화 기록: 보기 화면, 작성기, 이미지 붙이기·압축.
// 저장 형태(entries.data): { kind:"chat", left:{name,color}, right:{name,color}, messages:[{side,date,text,images:[주소]}] }
import { h, imgUrl } from "./util.js";
import { PAGE_SIZE, pageCount, buildPager, sliceFor } from "./chatpager.js";

export const CHAT_DEFAULT = () => ({
  kind: "chat",
  left: { name: "비니/카디아", color: "#1a1a1a" },
  right: { name: "녹티/디트리히", color: "#7a4a2b" },
  messages: [],
});

const isColor = (c) => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");

// 말풍선에 붙일 날짜: 마지막으로 정한 날짜를 기억해 두었다가 다음 글에서도 그대로 쓴다.
const dayStore = {
  get() { try { const v = localStorage.getItem("dk_chat_day"); return isDay(v) ? v : ""; } catch { return ""; } },
  set(v) { try { if (isDay(v)) localStorage.setItem("dk_chat_day", v); } catch { /* 저장 불가 환경 */ } },
};

function normalize(d) {
  const base = CHAT_DEFAULT();
  return {
    kind: "chat",
    left: { name: String(d.left?.name || base.left.name), color: isColor(d.left?.color) ? d.left.color : base.left.color },
    right: { name: String(d.right?.name || base.right.name), color: isColor(d.right?.color) ? d.right.color : base.right.color },
    messages: d.messages.map((m) => ({
      side: m?.side === "right" ? "right" : "left",
      date: String(m?.date || ""),
      text: String(m?.text || ""),
      images: Array.isArray(m?.images) ? m.images.filter((s) => typeof s === "string") : [],
    })),
  };
}

// 저장된 대화 데이터만 읽는다. 대화 형식이 아니면 null.
export function parseChatData(entry) {
  if (!entry?.data) return null;
  let d;
  try { d = JSON.parse(entry.data); } catch { return null; }
  if (!d || d.kind !== "chat" || !Array.isArray(d.messages)) return null;
  return normalize(d);
}

// 대화 문서 읽기. Archive의 예전 글(본문이 HTML 말풍선이나 "이름: 글" 형태)도 대화로 바꿔서 읽는다.
export function parseChat(entry) {
  const saved = parseChatData(entry);
  if (saved) return saved;
  if (entry?.section === "archive" && entry.body) return chatFromBody(entry.body, entry.entry_date || "");
  return null;
}

/* 예전 형식의 본문(HTML 말풍선 또는 "이름: 글" 줄)을 대화 데이터로 바꾼다. 읽을 수 없으면 null. */
export function chatFromBody(body, fallbackDate = "") {
  const src = String(body || "");
  if (!src.trim()) return null;
  const chat = CHAT_DEFAULT();
  let date = fallbackDate;
  const textOf = (node) => {
    if (!node) return "";
    const read = (n) => {
      if (n.nodeType === 3) return n.nodeValue || "";
      if (n.nodeType !== 1) return "";
      if (n.tagName === "BR") return "\n";
      return [...n.childNodes].map(read).join("");
    };
    return read(node).replace(/ /g, " ").replace(/\n{3,}/g, "\n\n").trim();
  };
  if (/chat-line|chat-bubble/.test(src)) {
    const doc = new DOMParser().parseFromString(src, "text/html");
    const walk = (parent) => {
      for (const node of parent.children) {
        if (node.classList?.contains("chat-date-divider")) { date = (node.textContent || "").trim() || date; continue; }
        if (node.classList?.contains("chat-line")) {
          const images = [...node.querySelectorAll("img")].map((i) => i.getAttribute("src") || "").filter(Boolean);
          const t = node.querySelector(".chat-text");
          chat.messages.push({ side: node.classList.contains("right") ? "right" : "left", date, text: textOf(t || node.querySelector(".chat-bubble") || node), images });
        } else if (node.children.length) walk(node);
      }
    };
    walk(doc.body);
  } else {
    // 마크다운: **이름:** 글  /  == 2026-05-15 == 날짜 줄
    const names = [];
    let cur = null;
    for (const raw of src.replace(/\r/g, "").split("\n")) {
      const dm = raw.match(/^\**\s*==\s*(\d{4}-\d{2}-\d{2})\s*==\s*\**$/) || raw.match(/^\s*[-─—]*\s*(\d{4}-\d{2}-\d{2})\s*[-─—]*\s*$/);
      if (dm) { date = dm[1]; cur = null; continue; }
      const mm = raw.match(/^\*\*([^*:]{1,30}):\*\*\s?(.*)$/);
      if (mm) {
        if (!names.includes(mm[1])) names.push(mm[1]);
        cur = { side: names.indexOf(mm[1]) === 0 ? "left" : "right", date, text: mm[2].replace(/\s+$/, ""), images: [] };
        chat.messages.push(cur);
        continue;
      }
      const im = raw.match(/^!\[[^\]]*\]\(([^)\s]+)\)\s*$/);
      if (im && cur) { cur.images.push(im[1]); continue; }
      if (cur && raw.trim()) cur.text += "\n" + raw.trim();
    }
    if (names[0]) chat.left.name = names[0];
    if (names[1]) chat.right.name = names[1];
  }
  const ok = chat.messages.filter((m) => m.text || m.images.length);
  if (!ok.length) return null;
  chat.messages = ok;
  return chat;
}

// 백업용 읽기 텍스트 (저장된 대화 데이터가 있는 문서만. 예전 본문은 백업에서 본문 그대로 나온다)
export function chatToMarkdown(entry) {
  const c = parseChatData(entry);
  if (!c) return "";
  const out = [`- 왼쪽: ${c.left.name} · 오른쪽: ${c.right.name}`, ""];
  let prev = "";
  for (const m of c.messages) {
    if (m.date && m.date !== prev) { out.push(`\n**== ${m.date} ==**\n`); prev = m.date; }
    const name = (m.side === "right" ? c.right : c.left).name;
    out.push(`**${name}:** ${m.text.replace(/\n/g, "  \n")}`);
    m.images.forEach((src) => out.push(`![](${src})`));
    out.push("");
  }
  return out.join("\n");
}

/* ───────── 이미지 크게 보기 (같은 문서의 이미지끼리 넘겨 본다) ───────── */
export function openChatViewer(urls, start = 0) {
  let i = start;
  const img = h("img", { alt: "" });
  const count = h("span", { class: "chat-lb-count" });
  const show = () => { img.src = urls[i]; count.textContent = `${i + 1} / ${urls.length}`; prev.disabled = i === 0; next.disabled = i === urls.length - 1; };
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const go = (d) => { const n = i + d; if (n >= 0 && n < urls.length) { i = n; show(); } };
  const onKey = (ev) => { if (ev.key === "Escape") close(); else if (ev.key === "ArrowLeft") go(-1); else if (ev.key === "ArrowRight") go(1); };
  const prev = h("button", { type: "button", class: "chat-lb-nav", "aria-label": "이전 사진", onclick: (ev) => { ev.stopPropagation(); go(-1); } }, "←");
  const next = h("button", { type: "button", class: "chat-lb-nav", "aria-label": "다음 사진", onclick: (ev) => { ev.stopPropagation(); go(1); } }, "→");
  const box = h("div", { class: "chat-lb", role: "dialog", "aria-label": "사진 크게 보기", onclick: close },
    h("button", { type: "button", class: "chat-lb-close", "aria-label": "닫기", onclick: close }, "×"),
    h("div", { class: "chat-lb-bar", onclick: (ev) => ev.stopPropagation() }, prev, count, next), img);
  img.addEventListener("click", (ev) => ev.stopPropagation());
  document.addEventListener("keydown", onKey);
  document.body.append(box);
  show();
}

/* ───────── 보기 화면 ───────── */
function bubbleNode(m, allUrls) {
  const bubble = h("div", { class: "chat-bubble" });
  if (m.text) bubble.append(h("div", { class: "chat-text" }, m.text));
  m.images.forEach((src) => {
    const url = imgUrl(src);
    if (!url) return;
    const idx = allUrls.indexOf(url);
    bubble.append(h("img", { class: "chat-img", src: url, alt: "", loading: "lazy",
      onclick: () => openChatViewer(allUrls, Math.max(0, idx)) }));
  });
  return h("div", { class: `chat-line ${m.side}` }, bubble);
}

export function applyColors(node, chat) {
  node.style.setProperty("--cl", chat.left.color);
  node.style.setProperty("--cr", chat.right.color);
}

// 말풍선이 100개를 넘으면 100개씩 페이지로 나눈다. 목록은 제목 영역 아래(맨 위)와 맨 아래에 보인다.
export function renderChatView(chat) {
  const total = chat.messages.length;
  const pages = pageCount(total);
  const allUrls = chat.messages.flatMap((m) => m.images.map(imgUrl).filter(Boolean));
  const wrap = h("div", { class: "chat-paged" });
  let cur = 1;
  const root = h("div", { class: "chat-view" });
  applyColors(root, chat);

  const drawBody = () => {
    root.replaceChildren();
    let prev = ""; // 페이지가 바뀌면 그 페이지 첫 말풍선에도 날짜 줄을 붙인다
    sliceFor(chat.messages, cur).forEach((m) => {
      if (m.date && m.date !== prev) { root.append(h("div", { class: "chat-date" }, m.date)); prev = m.date; }
      root.append(bubbleNode(m, allUrls));
    });
    if (!total) root.append(h("div", { class: "empty" }, "아직 말풍선이 없습니다."));
  };

  const go = (n) => {
    if (n < 1 || n > pages || n === cur) return;
    cur = n;
    draw();
    // 새 페이지의 맨 위(목록 줄)로 올라간다
    requestAnimationFrame(() => {
      const scroller = document.getElementById("right");
      if (scroller) scroller.scrollTop = 0;
      window.scrollTo?.({ top: 0 });
    });
  };

  const draw = () => {
    drawBody();
    wrap.replaceChildren();
    if (pages > 1) wrap.append(buildPager(pages, cur, go, "top"));
    wrap.append(root);
    if (pages > 1) wrap.append(buildPager(pages, cur, go, "bottom"));
  };

  draw();
  return wrap;
}

/* ───────── 이미지 줄이기 ───────── */
const MAX_SIDE = 1600;

// 스크린샷은 가로 1600px, JPG로 줄여 올린다. GIF·SVG와 이미 작은 파일은 그대로 둔다.
export async function shrinkImage(file) {
  if (!/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 400 * 1024) { bmp.close?.(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.86));
    if (!blob || blob.size >= file.size) return file;
    const base = (file.name || "image").replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/* X에서 복사한 내용(HTML)을 글로 바꾼다. */
function htmlText(node) {
  const block = /^(DIV|P|LI|BLOCKQUOTE)$/;
  const read = (n) => {
    if (n.nodeType === 3) return n.nodeValue || "";
    if (n.nodeType !== 1) return "";
    if (n.tagName === "BR") return "\n";
    let v = "";
    for (const c of n.childNodes) {
      const isBlock = c.nodeType === 1 && block.test(c.tagName);
      if (isBlock && v && !/\n$/.test(v)) v += "\n";
      v += read(c);
      if (isBlock && !/\n$/.test(v)) v += "\n";
    }
    return v;
  };
  return read(node).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/ /g, " ").trim();
}

/* ───────── 작성기 ───────── */
// deps: { upload(file) -> 주소, toast(text), onChange() }
// 말풍선을 누르면 그 자리에서 고치고, 끌어다 놓아 순서를 바꾼다.
export function buildChatEditor(chat, deps) {
  let insertAt = null;
  let editing = -1;
  let pending = [];
  let busy = 0;
  let dragFrom = -1;
  const changed = () => deps.onChange?.();

  const root = h("div", { class: "chat-edit" });
  const list = h("div", { class: "chat-view ce-list" });
  const status = h("div", { class: "msg", "aria-live": "polite" });
  const count = h("p", { class: "ce-count" });

  /* 발화자와 색 */
  const nameL = h("input", { type: "text", value: chat.left.name, maxlength: 30, "aria-label": "왼쪽 발화자" });
  const nameR = h("input", { type: "text", value: chat.right.name, maxlength: 30, "aria-label": "오른쪽 발화자" });
  const colL = h("input", { type: "color", value: chat.left.color, "aria-label": "왼쪽 말풍선 색" });
  const colR = h("input", { type: "color", value: chat.right.color, "aria-label": "오른쪽 말풍선 색" });
  const sendL = h("button", { type: "button", class: "btn" });
  const sendR = h("button", { type: "button", class: "btn" });
  const syncSpeakers = () => {
    chat.left.name = nameL.value.trim() || "왼쪽";
    chat.right.name = nameR.value.trim() || "오른쪽";
    chat.left.color = colL.value; chat.right.color = colR.value;
    applyColors(root, chat);
    const verb = insertAt === null ? "로 입력" : "로 삽입";
    sendL.textContent = chat.left.name + verb;
    sendR.textContent = chat.right.name + verb;
  };
  [nameL, nameR, colL, colR].forEach((el) => el.addEventListener("input", () => { syncSpeakers(); changed(); }));
  const speakers = h("details", { class: "ce-speakers" }, h("summary", {}, "발화자와 색상"),
    h("div", { class: "ce-speaker-grid" },
      h("label", {}, "왼쪽 발화자", nameL), h("label", {}, "왼쪽 색", colL),
      h("label", {}, "오른쪽 발화자", nameR), h("label", {}, "오른쪽 색", colR)));

  /* 이미지 올리기 */
  async function uploadAll(files) {
    const imgs = [...files].filter((f) => f.type.startsWith("image/"));
    const urls = [];
    for (let i = 0; i < imgs.length; i++) {
      status.textContent = `이미지 올리는 중… ${i + 1}/${imgs.length}`;
      busy++;
      try { urls.push(await deps.upload(await shrinkImage(imgs[i]))); } catch (err) {
        deps.toast?.(err.message || "이미지를 올리지 못했습니다.");
      } finally { busy--; }
    }
    status.textContent = urls.length ? `이미지 ${urls.length}장을 올렸습니다.` : "";
    return urls;
  }

  /* 말풍선 목록 */
  const actionBtn = (label, fn, title) => h("button", { type: "button", class: "ce-act", title, onclick: (ev) => { ev.stopPropagation(); fn(); } }, label);

  function reorder(from, to) {
    if (from < 0 || to < 0 || from === to || from + 1 === to) return;
    const [mv] = chat.messages.splice(from, 1);
    chat.messages.splice(to > from ? to - 1 : to, 0, mv);
    draw(); changed();
  }

  function messageNode(m, i, prevDate) {
    const frag = document.createDocumentFragment();
    if (m.date && m.date !== prevDate) frag.append(h("div", { class: "chat-date" }, m.date));
    const bubble = h("div", { class: "chat-bubble" });
    const isEdit = editing === i;
    if (isEdit) {
      const ta = h("textarea", { class: "ce-edit-text", rows: Math.min(16, Math.max(3, m.text.split("\n").length + 1)) });
      ta.value = m.text;
      const dateIn = h("input", { type: "date", value: m.date });
      const commit = () => {
        m.text = ta.value.trim(); m.date = dateIn.value || m.date;
        if (!m.text && !m.images.length) chat.messages.splice(i, 1);
        editing = -1; draw(); changed();
      };
      ta.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") { editing = -1; draw(); }
        else if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); commit(); }
      });
      bubble.append(ta, h("div", { class: "ce-edit-row" }, dateIn,
        h("button", { type: "button", class: "btn small", onclick: commit }, "확인"),
        h("button", { type: "button", class: "btn ghost small", onclick: () => { editing = -1; draw(); } }, "취소"),
        h("span", { class: "ce-hint" }, "Ctrl+Enter 확인 · Esc 취소")));
      setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
    } else {
      if (m.text) bubble.append(h("div", { class: "chat-text" }, m.text));
      m.images.forEach((src, k) => {
        const url = imgUrl(src);
        bubble.append(h("div", { class: "ce-img" },
          url ? h("img", { class: "chat-img", src: url, alt: "", loading: "lazy", draggable: "false" }) : h("div", { class: "ce-img-miss" }, "이미지를 불러올 수 없음"),
          h("button", { type: "button", class: "ce-img-x", "aria-label": "이미지 빼기", onclick: (ev) => { ev.stopPropagation(); m.images.splice(k, 1); if (!m.text && !m.images.length) chat.messages.splice(i, 1); draw(); changed(); } }, "×")));
      });
      if (!m.text && !m.images.length) bubble.append(h("div", { class: "chat-text" }, "(빈 말풍선)"));
      bubble.classList.add("clickable");
      bubble.title = "눌러서 고치기 · 끌어서 순서 바꾸기";
      bubble.addEventListener("click", (ev) => {
        if (ev.target.closest(".ce-img-x") || ev.target.closest("img")) return;
        if (getSelection()?.toString()) return;
        editing = i; draw();
      });
    }
    const line = h("div", { class: `chat-line ${m.side}` }, h("div", { class: "ce-wrap" }, bubble,
      isEdit ? "" : h("div", { class: "ce-actions" },
        actionBtn("앞에 삽입", () => { insertAt = i; syncSpeakers(); status.textContent = `${i + 1}번째 앞에 삽입합니다. 아래에서 발화자를 골라 주세요.`; composerBox.scrollIntoView({ block: "center", behavior: "smooth" }); ta.focus(); draw(); }),
        actionBtn("사진", () => pickFiles((files) => attachTo(i, files)), "사진 붙이기"),
        actionBtn("좌우", () => { m.side = m.side === "left" ? "right" : "left"; draw(); changed(); }, "왼쪽/오른쪽 바꾸기"),
        actionBtn("↑", () => move(i, -1), "위로"), actionBtn("↓", () => move(i, 1), "아래로"),
        actionBtn("삭제", () => { chat.messages.splice(i, 1); draw(); changed(); deps.toast?.("말풍선을 삭제했어요."); }))));

    // 끌어서 순서 바꾸기 (화면 안에서) / 사진 파일 놓기
    if (!isEdit) {
      line.draggable = true;
      line.addEventListener("dragstart", (ev) => {
        dragFrom = i;
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/x-chat-index", String(i));
        line.classList.add("dragging");
      });
      line.addEventListener("dragend", () => { dragFrom = -1; line.classList.remove("dragging"); list.querySelectorAll(".drop-before,.drop-after,.drop").forEach((n) => n.classList.remove("drop-before", "drop-after", "drop")); });
    }
    const half = (ev) => { const r = line.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2 ? "before" : "after"; };
    line.addEventListener("dragover", (ev) => {
      const types = ev.dataTransfer?.types || [];
      if (dragFrom >= 0 && dragFrom !== i) {
        ev.preventDefault();
        line.classList.toggle("drop-before", half(ev) === "before");
        line.classList.toggle("drop-after", half(ev) === "after");
      } else if (types.includes("Files")) { ev.preventDefault(); line.classList.add("drop"); }
    });
    line.addEventListener("dragleave", () => line.classList.remove("drop", "drop-before", "drop-after"));
    line.addEventListener("drop", (ev) => {
      const where = half(ev);
      line.classList.remove("drop", "drop-before", "drop-after");
      if (dragFrom >= 0) {
        ev.preventDefault(); ev.stopPropagation();
        const from = dragFrom; dragFrom = -1;
        reorder(from, where === "before" ? i : i + 1);
        return;
      }
      if (!ev.dataTransfer?.files?.length) return;
      ev.preventDefault(); ev.stopPropagation();
      attachTo(i, ev.dataTransfer.files);
    });
    frag.append(line);
    return frag;
  }

  function move(i, d) {
    const t = i + d;
    if (t < 0 || t >= chat.messages.length) return;
    const [mv] = chat.messages.splice(i, 1);
    chat.messages.splice(t, 0, mv);
    draw(); changed();
  }

  async function attachTo(i, files) {
    const urls = await uploadAll(files);
    if (!urls.length || !chat.messages[i]) return;
    chat.messages[i].images.push(...urls);
    draw(); changed();
  }

  function pickFiles(done) {
    const input = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
    input.addEventListener("change", () => { const f = [...input.files]; input.remove(); if (f.length) done(f); });
    document.body.append(input);
    input.click();
  }

  function draw() {
    list.replaceChildren();
    let prev = "";
    chat.messages.forEach((m, i) => { list.append(messageNode(m, i, prev)); if (m.date) prev = m.date; });
    if (!chat.messages.length) list.append(h("div", { class: "empty" }, "아래 입력칸에서 첫 말풍선을 추가해 보세요."));
    const pg = pageCount(chat.messages.length);
    count.textContent = `말풍선 ${chat.messages.length}개` + (pg > 1 ? ` · 보기 화면에서는 ${PAGE_SIZE}개씩 ${pg}페이지로 나뉩니다` : "");
    syncSpeakers();
    cancelInsert.hidden = insertAt === null;
  }

  /* 입력칸 */
  const ta = h("textarea", { class: "ce-text", rows: 4, placeholder: "대화를 입력하세요. 줄바꿈은 그대로 저장됩니다. 스크린샷은 Ctrl+V로 붙여 넣거나 끌어다 놓으세요.", "aria-label": "말풍선 내용" });
  // 날짜 칸은 오늘이 아니라 '마지막으로 정한 날짜'를 이어 간다. 직접 바꾸거나 X에서 복사한 날짜가 있을 때만 바뀐다.
  const lastMsgDate = [...chat.messages].reverse().find((m) => isDay(m.date))?.date || "";
  const dateIn = h("input", { type: "date", value: lastMsgDate || dayStore.get() || today(), "aria-label": "다음 말풍선에 쓸 날짜" });
  dateIn.addEventListener("input", () => { dayStore.set(dateIn.value); status.textContent = "다음 말풍선부터 이 날짜를 씁니다."; });
  const thumbs = h("div", { class: "ce-thumbs" });
  const cancelInsert = h("button", { type: "button", class: "btn ghost small", hidden: true, onclick: () => { insertAt = null; status.textContent = ""; draw(); } }, "삽입 취소");

  function drawThumbs() {
    thumbs.replaceChildren(...pending.map((url, k) => h("div", { class: "ce-thumb" },
      h("img", { src: imgUrl(url), alt: "" }),
      h("button", { type: "button", "aria-label": "이미지 빼기", onclick: () => { pending.splice(k, 1); drawThumbs(); } }, "×"))));
  }

  async function addPending(files) {
    const urls = await uploadAll(files);
    if (urls.length) { pending.push(...urls); drawThumbs(); changed(); }
  }

  function add(side) {
    if (busy) { status.textContent = "이미지를 올리는 중이에요. 잠시만 기다려 주세요."; return; }
    const text = ta.value.trim();
    if (!text && !pending.length) { ta.focus(); return; }
    const day = isDay(dateIn.value) ? dateIn.value : (dayStore.get() || today());
    const m = { side, date: day, text, images: pending.slice() };
    dayStore.set(day);
    if (insertAt === null) chat.messages.push(m); else chat.messages.splice(insertAt, 0, m);
    insertAt = null; pending = [];
    ta.value = ""; drawThumbs(); draw(); changed();
    status.textContent = "";
    ta.focus();
  }

  sendL.addEventListener("click", () => add("left"));
  sendR.addEventListener("click", () => add("right"));

  ta.addEventListener("paste", (ev) => {
    const cd = ev.clipboardData;
    if (!cd) return;
    const files = [...(cd.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) { ev.preventDefault(); addPending(files); return; }
    const html = cd.getData("text/html");
    if (!html || !html.includes("data-dekade-x-import")) return;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const payload = doc.querySelector('[data-dekade-x-import="1"]');
    if (!payload) return;
    ev.preventDefault();
    ta.value = htmlText(payload.querySelector(".dekade-x-body") || payload);
    const d = payload.getAttribute("data-date") || "";
    if (isDay(d)) {
      dateIn.value = d;
      dayStore.set(d);
      status.textContent = `X 본문과 날짜(${d})를 불러왔어요. 발화자를 골라 입력하세요.`;
    } else {
      status.textContent = `X 본문을 불러왔어요. 복사된 날짜가 없어서 기존 날짜(${dateIn.value})를 그대로 둡니다. 발화자를 골라 입력하세요.`;
    }
  });

  const composerBox = h("div", { class: "ce-composer" });
  const over = (ev) => { if (dragFrom < 0 && ev.dataTransfer?.types?.includes("Files")) { ev.preventDefault(); composerBox.classList.add("drop"); } };
  composerBox.addEventListener("dragover", over);
  composerBox.addEventListener("dragleave", () => composerBox.classList.remove("drop"));
  composerBox.addEventListener("drop", (ev) => {
    composerBox.classList.remove("drop");
    if (!ev.dataTransfer?.files?.length) return;
    ev.preventDefault();
    addPending(ev.dataTransfer.files);
  });
  composerBox.append(
    ta, thumbs,
    h("div", { class: "ce-composer-row" },
      h("label", { class: "ce-date" }, "날짜", dateIn),
      h("button", { type: "button", class: "btn ghost small", onclick: () => pickFiles(addPending) }, "사진 고르기"),
      cancelInsert),
    h("div", { class: "ce-send" }, sendL, sendR),
    count, status);

  root.append(speakers, list, composerBox);
  draw();
  drawThumbs();

  return {
    node: root,
    collect: () => JSON.parse(JSON.stringify({ kind: "chat", left: chat.left, right: chat.right, messages: chat.messages })),
    firstDate: () => chat.messages.find((m) => m.date)?.date || "",
    busy: () => busy > 0,
  };
}
