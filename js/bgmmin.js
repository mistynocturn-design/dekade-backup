// BGM 리모컨 최소화: 글을 쓸 때 거슬리면 작은 동그라미로 줄여 두고, 눌러서 다시 펼친다.
const KEY = "dk_bgm_min";
const get = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const put = (v) => { try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* 저장 불가 환경 */ } };

const NOTE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10l6 6 6-6"/></svg>';

function mk(tag, cls, label) {
  const el = document.createElement(tag);
  el.className = cls;
  if (tag === "button") el.type = "button";
  if (label) el.setAttribute("aria-label", label);
  return el;
}

function setup(root) {
  if (root.dataset.minReady) return;
  const head = root.querySelector(".bgm-head");
  if (!head) return;
  root.dataset.minReady = "1";

  const apply = (min) => {
    root.classList.toggle("mini", min);
    minBtn.setAttribute("aria-expanded", String(!min));
    chip.setAttribute("aria-label", "음악 리모컨 펼치기");
  };
  const minBtn = mk("button", "bgm-minbtn", "음악 리모컨 작게 줄이기");
  minBtn.title = "작게 줄이기";
  minBtn.innerHTML = DOWN;
  head.append(minBtn);

  const chip = mk("button", "bgm-chip", "음악 리모컨 펼치기");
  chip.title = "음악 리모컨 펼치기";
  chip.innerHTML = `${NOTE}<span class="bgm-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
  root.append(chip);

  minBtn.addEventListener("click", () => { put(true); apply(true); });
  chip.addEventListener("click", () => { put(false); apply(false); });
  apply(get());
}

function find() {
  const root = document.querySelector(".bgm");
  if (root) setup(root);
  return !!root;
}

if (!find()) {
  const obs = new MutationObserver(() => { if (find()) obs.disconnect(); });
  obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
}
