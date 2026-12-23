// 좁은 화면용 분류 메뉴: 가로 스크롤 탭 대신, 현재 분류를 보여 주는 막대를 눌러 펼친다.
// 탭은 app.js가 화면을 그릴 때마다 새로 만들어지므로, 바뀔 때마다 토글 막대를 다시 붙인다.
const tabs = document.getElementById("tabs");

function mount() {
  const active = tabs.querySelector(".tab.active");
  const name = active ? (active.firstChild?.textContent || "").trim() : "";
  let t = tabs.querySelector(".tabs-toggle");
  if (!t) {
    t = document.createElement("button");
    t.type = "button";
    t.className = "tabs-toggle";
    t.setAttribute("aria-expanded", "false");
    const kick = document.createElement("span");
    kick.textContent = "MENU";
    const b = document.createElement("b");
    const arrow = document.createElement("i");
    arrow.textContent = "▾";
    t.append(kick, b, arrow);
    t.addEventListener("click", () => {
      const open = tabs.classList.toggle("open");
      t.setAttribute("aria-expanded", String(open));
    });
    tabs.prepend(t);
  }
  t.querySelector("b").textContent = name || "분류를 골라 주세요";
}

if (tabs) {
  const watch = new MutationObserver(() => {
    watch.disconnect();
    tabs.classList.remove("open");
    mount();
    watch.observe(tabs, { childList: true });
  });
  watch.observe(tabs, { childList: true });
  // 같은 분류를 다시 눌러 화면이 안 바뀌어도 메뉴는 접는다.
  tabs.addEventListener("click", (ev) => {
    if (ev.target.closest(".tab")) {
      tabs.classList.remove("open");
      tabs.querySelector(".tabs-toggle")?.setAttribute("aria-expanded", "false");
    }
  });
  mount();
}
