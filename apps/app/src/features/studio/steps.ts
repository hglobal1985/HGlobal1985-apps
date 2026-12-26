/** 改到哪裡了：網站上的（base）、畫面上的（doc）、可以復原和重做的每一步。純函式（測試看 tests/studio-steps.test.ts）。 */
import { diff, type Edits, merge, type StudioDoc } from "@shared/studio.ts";

export type Steps = {
  base: StudioDoc;
  doc: StudioDoc;
  past: readonly StudioDoc[];
  next: readonly StudioDoc[];
  /** 正在連續改的是哪一項（打字時每個字不要各算一步）。 */
  key: string;
  at: number;
};
const MAX = 100;
/** 同一格隔多久再改就算新的一步。 */
const JOIN_MS = 1500;

export const begin = (base: StudioDoc, doc: StudioDoc = base): Steps => ({ base, doc, past: [], next: [], key: "", at: 0 });
export function change(s: Steps, doc: StudioDoc, key = "", now = Date.now()): Steps {
  if (doc === s.doc) return s;
  const joined = !!key && key === s.key && now - s.at < JOIN_MS && s.past.length > 0;
  return { ...s, doc, past: joined ? s.past : [...s.past.slice(1 - MAX), s.doc], next: [], key, at: now };
}
export function back(s: Steps): Steps {
  const doc = s.past.at(-1);
  return doc ? { ...s, doc, past: s.past.slice(0, -1), next: [s.doc, ...s.next], key: "" } : s;
}
export function forward(s: Steps): Steps {
  const [doc, ...next] = s.next;
  return doc ? { ...s, doc, past: [...s.past, s.doc], next, key: "" } : s;
}
/** 網站上的換成新的了（發布完、按了復原、別人改過）：還沒發布的修改接在新的上面。 */
export function rebase(s: Steps, base: StudioDoc): Steps {
  const edits = diff(s.base, s.doc);
  if (!Object.keys(edits).length) return begin(base);
  return begin(base, merge(base, edits, new Set(Object.keys(edits))).doc);
}
/**
 * 上次改到一半、還沒發布的（存在這支手機裡）接回來：別人後來也改過的那幾項不蓋掉，回傳有幾項。
 */
export function resume(base: StudioDoc, edits: Edits): { steps: Steps; skipped: number } {
  const m = merge(base, edits);
  return { steps: begin(base, m.doc), skipped: m.clashes.length };
}
