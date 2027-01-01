/**
 * 海報在背後慢慢傳（杜杜龍 2027-01-01：上傳時可以離開頁面）：全站同一條進度（files/uploads.ts）。
 * 還在編輯畫面：傳好一張就出現一張，和其他修改一起發布。已經離開：傳好以後直接放到網站上，會說放到哪裡，可以復原。
 */
import { api, errorText, RequestError } from "@kit/data";
import { flashText, type Picked, undoBar } from "@kit/ui";
import type { Published, SeriesEdit } from "@shared/studio-api.ts";
import type { StudioCourse } from "@shared/studio.ts";
import { sendLater } from "../files/uploads.ts";
import { addPoster, type Art } from "./art-list.ts";
import type { Desk } from "./desk.ts";
import { stale } from "./publish.ts";
import { sendImage } from "./send-image.ts";

/** 海報是誰的。 */
export type ArtHome = {
  /** 放在誰底下（課程、系列編號）。 */
  id: string;
  /** 編輯畫面還開著嗎。 */
  live: () => boolean;
  /** 放進正在編輯的內容。 */
  put: (make: (a: Art) => Art) => void;
  /** 已經離開：直接存到網站上。 */
  store: (keys: readonly string[]) => Promise<void>;
};
const stops = new Map<string, AbortController>();
/** 他放棄了這張卡的修改：還在傳的也不要了。 */
export function dropSending(id: string): void {
  stops.get(id)?.abort();
  stops.delete(id);
}
/** onFirst＝第一張傳好、畫面還開著（還沒有橫式封面的，接著框）。 */
export async function sendPosters(home: ArtHome, list: readonly Picked[], onFirst?: (key: string) => void): Promise<void> {
  const stop = stops.get(home.id) ?? new AbortController();
  stops.set(home.id, stop);
  const late: string[] = [];
  const bad: string[] = [];
  let ok = 0;
  await Promise.all(
    list.map((p) =>
      sendLater(p.name || "海報", (o) => sendImage("edm", home.id, p.file, o), async ({ key }) => {
        if (!home.live()) return void late.push(key);
        home.put((a) => addPoster(a, key));
        if (!ok++) onFirst?.(key);
      }, { signal: stop.signal })
        .catch((e: unknown) => void ((e instanceof RequestError && e.code === "cancelled") || bad.push(errorText(e))))
        .finally(p.forget),
    ),
  );
  if (stop.signal.aborted) return;
  if (bad.length) flashText(`有 ${bad.length} 張沒有傳上去：${bad[0]}`, "bad");
  if (!late.length) return;
  await home.store(late).catch((e: unknown) => flashText(`海報傳好了，但是沒有放上去：${errorText(e)}`, "bad"));
}

const added = (a: Art, keys: readonly string[]): Art => keys.reduce(addPoster, a);
/** 課程：還沒發布過的新卡接著放進留在手機的那一份；其他的只發布海報這一項。 */
export const courseHome = (desk: Desk): ArtHome => {
  const put: ArtHome["put"] = (make) => desk.set((d) => ({ ...d, course: { ...d.course, ...make(d.course) } }));
  return {
    id: desk.id, live: () => desk.live, put,
    store: async (keys) => {
      if (desk.fresh) return put((a) => added(a, keys)), flashText("海報傳好了，放在還沒發布的那張新卡裡", "good");
      const now = (await api<StudioCourse>("GET", `/studio/courses/${desk.id}`)).doc.course;
      const next = added(now, keys);
      const edits = { "c.posters": [now.posters, next.posters], ...(next.edm === now.edm ? {} : { "c.edm": [now.edm, next.edm] }) };
      const r = await api<Published>("POST", `/studio/courses/${desk.id}/publish`, { edits, keep: Object.keys(edits) });
      stale(desk.id);
      if (r.undo) undoBar({ ...r.undo, label: `${keys.length} 張海報放上「${now.title}」了` }, () => stale(desk.id));
    },
  };
};
/** 系列。 */
export const seriesHome = (id: string, live: () => boolean, put: ArtHome["put"]): ArtHome => ({
  id, live, put,
  store: async (keys) => {
    const path = `/studio/series/${encodeURIComponent(id)}`;
    const now = (await api<SeriesEdit>("GET", path)).doc;
    const next = added(now, keys);
    await api("PUT", path, { change: { posters: next.posters, edm: next.edm } });
    stale();
    flashText(`${keys.length} 張海報放上「${now.shown || now.name}」了`, "good");
  },
});
