// TRPG 보기 화면의 도구줄(장면·필터·판정·리플레이·음악·수정·검색)을 접고 펴는 단추.
// trpg.js 는 건드리지 않고, 도구줄이 화면에 나타날 때 단추만 덧붙인다. 이 파일에 문제가 생겨도 뷰어는 그대로 동작한다.
// 처음 상태: 폰(좁은 화면)은 접힘, PC는 펼침. 한 번 직접 바꾸면 그 선택을 이 기기에서 기억한다.
const KEY = "dk_trpg_tools";
const narrow = matchMedia("(max-width: 840px)");
const store = {
  get() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* 저장 불가 환경 */ } },
};
const startFolded = () => { const s = store.get(); return s ? s === "closed" : narrow.matches; };

function attach(tools) {
  if (tools.dataset.fold) return;
  const row = tools.querySelector(".tv-trow");
  const ttl = tools.querySelector(".tv-ttl");
  if (!row || !ttl) return;
  tools.dataset.fold = "1";
  const root = tools.closest(".tv");

  const toggle = document.createElement("button");
  toggle.type = "button"; toggle.className = "tv-tbtn tv-fold";
  const play = tools.querySelector(".tv-pbtn");
  let mini = null;
  if (play) {
    mini = document.createElement("button");
    mini.type = "button"; mini.className = "tv-tbtn tv-fold-mini"; mini.textContent = "♪";
    mini.setAttribute("aria-label", "음악 재생·정지");
    mini.addEventListener("click", () => play.click());
  }

  const filtered = () => !!root?.querySelector(".tv-item[hidden]");
  const paint = () => {
    const folded = tools.classList.contains("folded");
    toggle.textContent = folded ? `▼ 도구${filtered() ? " ●" : ""}` : "▲ 접기";
    toggle.setAttribute("aria-expanded", String(!folded));
    toggle.title = folded ? "도구 줄 펼치기" : "도구 줄 접기";
    if (mini) { mini.hidden = !folded; mini.classList.toggle("on", play.classList.contains("playing")); }
  };
  const fold = (on, remember) => {
    tools.classList.toggle("folded", on);
    if (on) tools.querySelectorAll(".tv-pop").forEach((p) => { p.hidden = true; });
    if (remember) store.set(on ? "closed" : "open");
    paint();
  };
  toggle.addEventListener("click", (ev) => { ev.stopPropagation(); fold(!tools.classList.contains("folded"), true); });

  ttl.after(...(mini ? [mini, toggle] : [toggle]));
  fold(startFolded(), false);

  // 필터·검색으로 가려진 줄이 생기거나 음악이 켜지고 꺼지면 접은 줄의 표시도 따라 바꾼다.
  let raf = 0;
  const later = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
  const feed = root?.querySelector(".tv-feed");
  if (feed) new MutationObserver(later).observe(feed, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  if (play) new MutationObserver(later).observe(play, { attributes: true, attributeFilter: ["class"] });
}

function scan() { document.querySelectorAll(".tv-tools:not([data-fold])").forEach(attach); }

const host = document.getElementById("right");
if (host) {
  let raf = 0;
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); })
    .observe(host, { childList: true, subtree: true });
  scan();
}
