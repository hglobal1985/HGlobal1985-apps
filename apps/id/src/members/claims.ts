/** 「請人幫我接回來」：換了登入方式、沒辦法自己確認的人，由杜杜龍看過再接到原本的帳號。 */
import type { link as linkFn } from "../auth/identity.ts";
import { ownerOf } from "../auth/identity.ts";
import { type Provider, PROVIDER_NAME } from "../auth/providers.ts";
import type { Ctx } from "../env.ts";
import type { Who } from "../lib/changes.ts";
import { both, inChunks, marks, note, row, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import { FIND_NAMES } from "./names.ts";

type ClaimRow = { id: string; provider: Provider; subject: string; email: string | null; name: string; note: string | null; state: string; at: string };
export type Claim = { id: string; provider: string; name: string; note: string | null; email: string | null; at: string; /** 名字一樣的人。 */ guess: { id: string; name: string }[]; /** 等不及先開了新帳號：要用「合併」把兩個合起來。 */ opened: { id: string; name: string } | null };

export async function claimList(c: Ctx): Promise<Claim[]> {
  const list = await rows<ClaimRow>(c.vault, "SELECT id, provider, subject, email, name, note, state, at FROM claims WHERE state = 'waiting' ORDER BY at LIMIT 100");
  const names = [...new Set(list.map((x) => norm(x.name)))];
  const [found, owners] = await Promise.all([
    inChunks(names, 80, (part) => rows<{ norm: string; id: string; display: string; registered: number }>(c.roster, FIND_NAMES(marks(part.length)), ...part)),
    inChunks(list, 40, (part) => rows<{ provider: string; subject: string; member_id: string }>(c.vault, `SELECT provider, subject, member_id FROM identities WHERE (provider, subject) IN (VALUES ${part.map(() => "(?, ?)").join(", ")})`, ...part.flatMap((x) => [x.provider, x.subject]))),
  ]);
  const who = owners.length ? await rows<{ id: string; display: string }>(c.roster, `SELECT id, display FROM persons WHERE id IN (${marks(owners.length)})`, ...owners.map((o) => o.member_id)) : [];
  return list.map((x) => {
    const own = owners.find((o) => o.provider === x.provider && o.subject === x.subject)?.member_id;
    return {
      id: x.id, provider: PROVIDER_NAME[x.provider], name: x.name, note: x.note, email: x.email, at: x.at,
      guess: found.filter((f) => f.norm === norm(x.name) && f.registered === 1).map((f) => ({ id: f.id, name: f.display })), opened: own ? { id: own, name: who.find((p) => p.id === own)?.display ?? "" } : null,
    };
  });
}

/** member＝接到這個人；null＝不接。他已經開了新帳號時，請改用合併。 */
export async function claimDecide(c: Ctx, id: string, member: string | null, who: Who, link: typeof linkFn): Promise<{ ok: true }> {
  const x = (await row<ClaimRow>(c.vault, "SELECT id, provider, subject, email, name, note, state, at FROM claims WHERE id = ?", id)) ?? fail(404, "not_found", "找不到這一件");
  if (x.state !== "waiting") return fail(409, "done", "這一件已經處理過了");
  if (member) {
    const p = await row<{ state: string; registered: number }>(c.roster, "SELECT state, registered FROM persons WHERE id = ?", member);
    if (!p || p.state !== "ok" || p.registered !== 1) return fail(404, "no_member", "找不到這位會員，或帳號停用中");
    const owner = await ownerOf(c, { provider: x.provider, sub: x.subject });
    if (owner && owner !== member) return fail(409, "in_use", "這個登入帳號已經開了新帳號，請改用「合併帳號」把兩個合起來");
    if (!owner) await link(c, member, { provider: x.provider, sub: x.subject, email: x.email ?? undefined, name: x.name } as Parameters<typeof linkFn>[2], "staff", who.by);
  }
  await both(
    c, "claim",
    [st("UPDATE claims SET state = ?, member_id = ?, decided_at = ?, by_id = ? WHERE id = ?", member ? "done" : "no", member, c.at, who.by, id)],
    [note(c, member ? "claim.done" : "claim.no", member, who.by, who.app, { provider: x.provider, name: x.name })],
  );
  return { ok: true };
}
