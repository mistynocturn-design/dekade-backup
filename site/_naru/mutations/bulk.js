import { isOwner, SECTIONS, VISIBILITIES } from "../modules/auth.js";

// 공개 범위 일괄 변경 (오너 전용). section이 비어 있으면 모든 분류.
export async function setVisibility(ctx, { token, section, visibility, lockPassword } = {}) {
  if (!(await isOwner(ctx, token))) ctx.fail("AUTH_REQUIRED", "오너 로그인이 필요합니다. 다시 접속해 주세요.");
  if (!VISIBILITIES.includes(visibility)) ctx.fail("INVALID_REQUEST", "공개 범위가 올바르지 않습니다.");
  const all = !section;
  if (!all && !SECTIONS.includes(section)) ctx.fail("INVALID_REQUEST", "분류가 올바르지 않습니다.");

  let lockHash = "";
  if (visibility === "locked") {
    if (typeof lockPassword !== "string" || lockPassword.length < 4 || lockPassword.length > 200) {
      ctx.fail("INVALID_REQUEST", "열람 비밀번호는 4자 이상이어야 합니다.");
    }
    lockHash = await ctx.passwords.hash(lockPassword);
  }
  const res = all
    ? await ctx.sql`UPDATE entries SET visibility = ${visibility}, lock_hash = ${lockHash}, updated_at = ${ctx.now}`
    : await ctx.sql`UPDATE entries SET visibility = ${visibility}, lock_hash = ${lockHash}, updated_at = ${ctx.now} WHERE section = ${section}`;
  return { ok: true, changed: res?.rowsAffected ?? res?.changes ?? null };
}
