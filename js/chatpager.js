// Archive 대화 보기: 말풍선 100개마다 페이지를 나눈다. 목록은 맨 위와 맨 아래, 두 곳에 보인다.
import { h } from "./util.js";

export const PAGE_SIZE = 100;

// 스타일 파일은 이 모듈이 처음 쓰일 때 한 번만 붙인다.
if (!document.querySelector('link[data-chatpager]')) {
  document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/chatpager.css?v=1", import.meta.url).href, "data-chatpager": "1" }));
}

export function pageCount(total) { return Math.max(1, Math.ceil(total / PAGE_SIZE)); }

// pages: 전체 페이지 수, cur: 현재(1부터), go(n): 이동
export function buildPager(pages, cur, go, where) {
  const nav = h("nav", { class: `chat-pager ${where}`, "aria-label": "대화 페이지" });
  const prev = h("button", { type: "button", class: "cp-step", disabled: cur <= 1, onclick: () => go(cur - 1) }, "이전");
  const next = h("button", { type: "button", class: "cp-step", disabled: cur >= pages, onclick: () => go(cur + 1) }, "다음");
  const nums = h("span", { class: "cp-nums" });
  for (let n = 1; n <= pages; n++) {
    if (n > 1) nums.append(h("span", { class: "cp-sep", "aria-hidden": "true" }, "/"));
    nums.append(n === cur
      ? h("span", { class: "cp-num cur", "aria-current": "page" }, String(n))
      : h("button", { type: "button", class: "cp-num", "aria-label": `${n}페이지`, onclick: () => go(n) }, String(n)));
  }
  nav.append(prev, nums, next);
  return nav;
}

// 말풍선 배열에서 page(1부터)에 해당하는 구간
export function sliceFor(messages, page) {
  const from = (page - 1) * PAGE_SIZE;
  return messages.slice(from, from + PAGE_SIZE);
}
