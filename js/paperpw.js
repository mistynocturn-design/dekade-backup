// 오너 접속 창과 열람 비밀번호 화면을 줄 메모지 "Password" 모양으로 바꾼다. (app.js 는 건드리지 않고, 화면에 나타나는 순간 꾸민다)
// 또한 문서 편집 화면의 "열람 비밀번호" 칸에, 비워 두면 오너 비밀번호로 열린다는 안내를 붙인다.
const span = (cls) => { const t = document.createElement("span"); t.className = cls; t.setAttribute("aria-hidden", "true"); return t; };

// 종이 한 장에 커피 자국·테이프·Enter 도장 단추를 붙인다. (이미 붙어 있으면 건너뜀)
function finish(paper) {
  if (paper.dataset.done) return;
  paper.dataset.done = "1";
  if (!paper.querySelector(":scope > .pw-tape")) paper.prepend(span("pw-tape"));
  paper.prepend(span("pw-coffee"));
  paper.querySelectorAll("button[type=submit]").forEach((b) => { b.textContent = "Enter"; });
}

// 열람 비밀번호를 비워 두면 오너 접속 비밀번호가 쓰인다. (서버: modules/lock.js)
function lockHint() {
  document.querySelectorAll("label").forEach((l) => {
    if (l.dataset.lk) return;
    if (!(l.firstChild?.textContent || "").trim().startsWith("열람 비밀번호")) return;
    const input = l.querySelector("input[type=password]");
    if (!input) return;
    l.dataset.lk = "1";
    const keep = input.placeholder.startsWith("비워 두면 기존");
    if (!keep) input.placeholder = "비워 두면 오너 비밀번호로 열려요";
    let help = l.querySelector(".help");
    if (!help) { help = document.createElement("div"); help.className = "help"; l.append(help); }
    help.textContent = keep
      ? "비워 두면 지금 쓰는 비밀번호가 그대로예요. 오너 비밀번호로 되돌리려면 공개 범위를 다른 것으로 한 번 저장한 뒤 다시 비밀번호 공개로 바꾸세요."
      : "비워 두면 오너 접속에 쓰는 비밀번호로 열려요. 이 문서만 다른 비밀번호를 쓰려면 여기에 입력하세요.";
  });
}

function dress() {
  const card = document.querySelector("#overlay .card");
  if (card && !card.dataset.pw) {
    const h2 = card.querySelector("h2");
    const pws = card.querySelectorAll("input[type=password]");
    if (h2 && h2.textContent.trim() === "오너 권한으로 접속" && pws.length === 1) {
      card.dataset.pw = "1";
      card.classList.add("pw-paper");
      h2.textContent = "Password";
      [...card.children].forEach((c) => { if (c.tagName === "P") c.remove(); });
      pws[0].placeholder = "";
      pws[0].setAttribute("aria-label", "Password");
    }
  }
  const gate = document.querySelector("#right .gate");
  if (gate && !gate.dataset.pw) {
    gate.dataset.pw = "1";
    gate.classList.add("pw-paper");
    gate.querySelectorAll(":scope > p").forEach((p) => p.remove());
    const input = gate.querySelector("input");
    if (input) { input.placeholder = ""; input.setAttribute("aria-label", "Password"); }
    const title = document.createElement("div");
    title.className = "pw-title";
    title.textContent = "Password";
    gate.prepend(title);
  }
  document.querySelectorAll(".pw-paper:not([data-done])").forEach(finish);
  lockHint();
}

let raf = 0;
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; dress(); }); };
const start = () => {
  const ov = document.getElementById("overlay");
  const right = document.getElementById("right");
  const mo = new MutationObserver(schedule);
  if (ov) mo.observe(ov, { childList: true, subtree: true });
  if (right) mo.observe(right, { childList: true, subtree: true });
  dress();
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
