// 스크롤바는 평소에 숨기고, 스크롤하는 동안에만 잠깐 보이게 한다. (보이는 모양은 css/lists.css)
const timers = new WeakMap();

addEventListener("scroll", (ev) => {
  const t = ev.target === document ? document.documentElement : ev.target;
  if (!(t instanceof Element)) return;
  t.classList.add("is-scrolling");
  clearTimeout(timers.get(t));
  timers.set(t, setTimeout(() => t.classList.remove("is-scrolling"), 900));
}, { capture: true, passive: true });
