// 글을 끝까지 읽은 뒤 스크롤을 다시 올리지 않아도 되도록, 글 맨 아래에도 위쪽과 같은 '뒤로 가기' 단추를 붙인다.
// 위쪽 단추(a.back)의 주소와 글자(닫기·목록으로·목록으로 돌아가기 등)를 그대로 따라 하므로 탭마다 따로 만들 필요가 없다.
// 이미 맨 아래에 뒤로 가기가 있는 화면(갤러리·글 서재)과, 글을 고치는 화면에는 붙이지 않는다.
// 이 파일에 문제가 생겨도 다른 화면은 그대로 동작한다.
const host = document.getElementById("right");

const isEntry = () => /^#\/s\/[^/]+\/\d+/.test(location.hash);

function place(right, bar) {
  const rp = right.querySelector(".rp-view");
  if (rp) { // 역극: 글 목록 끝, 입력줄 위
    const feed = rp.querySelector(".rp-feed");
    if (feed) { feed.after(bar); return; }
  }
  const tv = right.querySelector(".tv");
  if (tv) { // TRPG 로그: 로그 끝
    const feed = tv.querySelector(".tv-feed");
    if (feed) { feed.after(bar); return; }
  }
  right.append(bar);
}

function scan() {
  if (!host || !isEntry()) return;
  if (host.querySelector(".bb-bar")) return;
  if (host.querySelector(".editbar, .gate, .wd-foot")) return; // World 문서는 맨 아래 ALL FILES 줄이 있다
  const top = host.querySelector("a.back");
  if (!top) return;
  const last = host.lastElementChild;
  if (last && last.querySelector?.("a.back")) return; // 맨 아래에 이미 있음 (갤러리·글 서재)
  const href = top.getAttribute("href");
  if (!href) return;
  const a = document.createElement("a");
  a.className = "btn ghost back";
  a.href = href;
  a.textContent = top.textContent.trim() || "목록으로";
  const bar = document.createElement("div");
  bar.className = "bb-bar";
  bar.append(a);
  place(host, bar);
}

if (host) {
  let raf = 0;
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); })
    .observe(host, { childList: true });
  scan();
}
