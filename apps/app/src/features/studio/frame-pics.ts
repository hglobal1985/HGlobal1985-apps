/**
 * 指定的那一格畫面：一選好就請伺服器先抓，抓好了畫面上每一個地方（這一格、教材清單、發布以後的課程頁）一起換上去。
 * 放在編輯畫面外面：選好就離開、馬上按發布，照樣會問到抓好為止。
 */
import { useEffect } from "react";
import { api } from "@kit/data";
import { createStore } from "@kit/store";
import type { FrameAnswer } from "@shared/still.ts";
import type { LessonDoc, MediaInfo } from "@shared/studio.ts";
import { lessonPic } from "./pics.ts";
import { stale } from "./publish.ts";

const got = createStore<Readonly<Record<string, FrameAnswer>>>({});
const asking = new Set<string>();
const keyOf = (media: string, sec: number): string => `${media}@${sec}`;
/** 前一分鐘問得勤一點（平常十幾秒就好），之後慢慢問。 */
const gap = (n: number): number => (n < 15 ? 4000 : 30_000);
const MOST = 60;

/** 抓這一格。again＝他自己按的：之前抓不到的馬上重來。 */
export async function askFrame(media: string, sec: number, again = false): Promise<void> {
  const key = keyOf(media, sec);
  if (asking.has(key)) return;
  asking.add(key);
  try {
    for (let n = 0; n < MOST; n++) {
      const a = await api<FrameAnswer>("POST", "/studio/frames", { media, sec, ...(again && n === 0 ? { again } : {}) });
      got.set((s) => ({ ...s, [key]: a }));
      if (a.state !== "wait") {
        if (n && a.state === "done") stale(); // 發布在前、抓好在後：開著的課程頁也要換
        return;
      }
      await new Promise((r) => setTimeout(r, gap(n)));
    }
  } catch {
    // 沒有網路：下次打開這一張卡再問
  } finally {
    asking.delete(key);
  }
}
/** 教材的圖，和指定的那一格抓到哪裡了（沒有指定、已經有圖的是 undefined）。 */
export function useLessonPic(l: LessonDoc, m: MediaInfo | undefined): { pic: string | null; frame: FrameAnswer | undefined } {
  const own = lessonPic(l, m);
  const need = !own && !l.cover && l.thumbSec !== null && (m?.type === "youtube" || m?.type === "mux");
  const [media, sec] = [need ? m.id : "", l.thumbSec ?? 0];
  const frame = got.use((s) => (media ? s[keyOf(media, sec)] : undefined));
  useEffect(() => {
    if (media) void askFrame(media, sec);
  }, [media, sec]);
  return { pic: own ?? frame?.pic ?? null, frame };
}
