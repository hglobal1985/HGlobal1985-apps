/** 三種身分這一頁，每一塊都拿一樣的東西：目錄、草稿、正在看哪一種身分、怎麼改。 */
import type { AudienceBook, AudienceDoc } from "@shared/audience.ts";
import type { AudienceRule } from "@shared/gate.ts";
import type { MemberKind } from "@shared/member.ts";

export const AUDIENCE = "/admin/audience";
export type Part = { book: AudienceBook; doc: AudienceDoc; kind: MemberKind; edit: (f: (d: AudienceDoc) => AudienceDoc) => void };
/** 改這一種身分「看得到什麼」的其中幾欄。 */
export const editRule = (p: Part, f: (r: AudienceRule) => Partial<AudienceRule>): void => p.edit((d): AudienceDoc => ({ ...d, audience: { ...d.audience, [p.kind]: { ...d.audience[p.kind], ...f(d.audience[p.kind]) } } }));
