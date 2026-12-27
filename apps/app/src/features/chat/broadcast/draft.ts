/** 群發的草稿：寫到一半離開、關掉再回來都還在；附件在背後傳，不用等在這一頁。登出就清掉。 */
import { api, errorText, RequestError } from "@kit/data";
import { createStore } from "@kit/store";
import type { Picked } from "@kit/ui";
import { BC_FILTERS, BC_MAX, type BcFilter, type BcPart, type BcSender, noFilter, unitOfAs } from "@shared/chat.ts";
import { flashText } from "@kit/ui";
import { uploadLater } from "../../files/uploads.ts";
import { keepSoon, onPerson, readKept } from "../keep.ts";
import { kindOut, type Sink } from "../sink.ts";

/** 附件：還在傳的沒有 id。 */
export type Part = BcPart & { key: string; up?: number; bad?: string };
export type Draft = { sender: BcSender | null; body: string; parts: Part[]; filter: BcFilter; /** 預約：當地的日期和時間。 */ day: string | null; time: string };
const fresh = (): Draft => ({ sender: null, body: "", parts: [], filter: noFilter(), day: null, time: "09:00" });
const NAME = "draft:bc";
const first = (): Draft => {
  const old = readKept<Draft>(NAME);
  return old ? { ...fresh(), ...old, filter: { ...noFilter(), ...old.filter } } : fresh();
};
export const draft = createStore<Draft>(fresh());
let read = false;
/** 進到這一頁才讀手機裡存的。 */
export function openDraft(): void {
  if (!read) draft.set(first());
  read = true;
}
onPerson(() => {
  read = false;
  draft.set(fresh());
});
export const isBlank = (d: Draft): boolean => !d.body && !d.parts.length && !d.day && BC_FILTERS.every((k) => !d.filter[k].length);
export function edit(to: Partial<Draft> | ((d: Draft) => Partial<Draft>)): void {
  const d = draft.get();
  draft.set({ ...d, ...(typeof to === "function" ? to(d) : to) });
  // 還沒傳好的附件不存：下次打開時檔案已經不在手上了。
  keepSoon(NAME, () => {
    const now = draft.get();
    return isBlank(now) ? null : { ...now, parts: now.parts.filter((p) => p.id) };
  });
}
/** 換一個身分發。中心只能發給自己中心的會員，「中心」這個條件就不用了。 */
export const sendAs = (sender: BcSender): void => edit((d) => ({ sender, filter: unitOfAs(sender) ? { ...d.filter, units: [] } : d.filter }));
/** 發出去以後：內容清掉，身分留著。 */
export const clearDraft = (): void => edit({ ...fresh(), sender: draft.get().sender });

const patch = (key: string, to: Partial<Part>): void => edit((d) => ({ parts: d.parts.map((p) => (p.key === key ? { ...p, ...to } : p)) }));
export const dropPart = (key: string): void => edit((d) => ({ parts: d.parts.filter((p) => p.key !== key) }));
let n = 0;
function add(list: Omit<Part, "key">[]): Part[] {
  const room = BC_MAX.parts - draft.get().parts.length;
  if (list.length > room) flashText(`附件最多 ${BC_MAX.parts} 個`, "bad");
  const parts = list.slice(0, Math.max(0, room)).map((p) => ({ ...p, key: `${Date.now()}-${n++}` }));
  edit((d) => ({ parts: [...d.parts, ...parts] }));
  return parts;
}
async function send(key: string, f: Picked): Promise<void> {
  try {
    await uploadLater(
      f,
      async (got) => {
        const r = await api<{ items: { id: string }[]; had: { id: string }[] }>("POST", "/locker/files", { items: [{ hash: got.hash, name: f.name }], chat: true });
        patch(key, { id: r.items[0]?.id ?? r.had[0]?.id ?? "", up: undefined });
      },
      (up) => patch(key, { up }),
    );
  } catch (e) {
    if (e instanceof RequestError && e.cancelled) dropPart(key);
    else patch(key, { up: undefined, bad: errorText(e) });
  } finally {
    f.forget();
  }
}
/** 「＋」挑好的放進草稿。 */
export const bcSink: Sink = {
  word: "加入",
  files: (kind, files) => add(files.map((f) => ({ kind, id: "", name: f.name, up: 0 }))).forEach((p, i) => void send(p.key, files[i]!)),
  cloud: (files) => void add(files.map((f) => ({ kind: kindOut(f), id: f.id, name: f.name }))),
  text: (text) => edit((d) => ({ body: d.body ? `${d.body.trimEnd()}\n${text}` : text })),
  people: (people) => void add(people.map((p) => ({ kind: "contact", id: p.id, name: p.name }))),
};
/** 預約時間：用這支手機的時區算。 */
export const sendAtOf = (d: Pick<Draft, "day" | "time">): string | null => (d.day ? new Date(`${d.day}T${d.time}:00`).toISOString() : null);
