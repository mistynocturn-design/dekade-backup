// 컴퓨터에 있는 파일을 원본 그대로 나루 미디어에 올린다.
// 나루 계정(관리자)으로 로그인해 두었으면 그 자격으로 올리고(개수 제한이 훨씬 넉넉하다),
// 아니면 방문자 업로드(나루 '사이트 접근' 설정, 한 시간에 10개)를 쓴다. 올리는 화면은 오너 모드에서만 보인다.
//
// '깃헙에서 선택하기'로 고른 이미지·음악은 올리지 않는다. 그런 파일은 mediaRef() 로 만든 표시용 파일로
// 편집 화면에 전달되고, uploadMedia() 가 그 파일을 만나면 올리지 않고 경로(media/…)만 돌려준다.

export const MAX_BYTES = 100 * 1024 * 1024;

const TINY_PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const REF_PREFIX = "dkmedia:";
const REFS = new WeakSet();

/** 깃헙 파일(경로 또는 https 주소)을 가리키는 표시용 파일. 내용은 비어 있는 1픽셀 그림이다. */
export function mediaRef(path, type = "image/png") {
  const f = new File([TINY_PNG], `${REF_PREFIX}${path}`, { type });
  REFS.add(f);
  return f;
}
export const isMediaRef = (f) => !!f && (REFS.has(f) || String(f.name || "").startsWith(REF_PREFIX));
/** 표시용 파일이 가리키는 경로. (일반 파일이면 이름 그대로) */
export const refPath = (f) => (isMediaRef(f) ? String(f.name).slice(REF_PREFIX.length) : String(f?.name || ""));

/**
 * 파일(또는 경로)에서 곡 제목을 만든다.
 * "08. 時計WORK1 - Nush.mp3" → "08. 時計WORK1 - Nush" (띄어쓰기가 있는 이름은 그대로)
 * "rainy-day_01.mp3" → "rainy day 01" (영문 소문자 이름표처럼 붙여 쓴 이름만 하이픈·밑줄을 띄어쓰기로)
 */
export function fileTitle(fileOrPath) {
  let s = typeof fileOrPath === "string" ? fileOrPath : refPath(fileOrPath);
  s = s.split(/[?#]/)[0].split("/").pop() || "";
  try { s = decodeURIComponent(s); } catch { /* 그대로 */ }
  s = s.replace(/\.[^.]+$/, "").trim();
  return /\s/.test(s) ? s : s.replace(/[-_]+/g, " ").trim();
}

function fail(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function uploader(naru) {
  try {
    const admin = await naru.auth.session();
    if (admin?.media?.upload) return { client: admin, admin: true };
  } catch { /* 로그인 안 됨: 방문자로 올린다 */ }
  return { client: naru, admin: false };
}

export async function uploadMedia(naru, file, onProgress) {
  if (!file) throw fail("파일을 고르지 못했습니다.", "INVALID_REQUEST");
  if (isMediaRef(file)) return { url: refPath(file), ref: true };
  if (file.size > MAX_BYTES) throw fail("파일이 너무 큽니다. 한 개당 100MB까지 올릴 수 있습니다.", "INVALID_REQUEST");
  const { client, admin } = await uploader(naru);
  try {
    return await client.media.upload(file, { keepOriginal: true, onProgress });
  } catch (e) {
    switch (e?.code) {
      case "ACCESS_DENIED":
        throw fail("업로드가 아직 꺼져 있습니다. 나루 ‘사이트 접근’에서 방문자 업로드를 켜 주세요.", e.code);
      case "RATE_LIMITED":
        throw fail(admin
          ? "한 시간에 올릴 수 있는 개수를 넘었습니다. 잠시 뒤에 이어서 올려 주세요."
          : "한 시간에 올릴 수 있는 개수(10개)를 넘었습니다. ‘깃헙에서 선택하기’를 쓰면 올리기 한도와 상관없이 넣을 수 있어요.", e.code);
      case "QUOTA_EXCEEDED":
        throw fail("나루 저장 공간이 가득 찼습니다. 백업 후 GitHub로 옮겨 주세요.", e.code);
      default:
        throw e;
    }
  }
}
