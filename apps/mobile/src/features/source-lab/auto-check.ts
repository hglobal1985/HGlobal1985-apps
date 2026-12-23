import { engine } from "@/features/player/engine";
import { playbackFingerprint, type Track } from "@/features/player/engine.types";

/** 一項檢測結果：ok＝true 正常、false 不正常、null 還在測。 */
export type CheckRow = { key: string; label: string; ok: boolean | null; detail: string };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 每 0.1 秒看一次，直到條件成立；回傳花了幾毫秒，逾時、播放器出錯或換成別支影片回 null。 */
async function until(key: string, ok: () => boolean, limit: number): Promise<number | null> {
  const t0 = Date.now();
  while (Date.now() - t0 < limit) {
    const s = engine.getSnapshot();
    if (s.track?.key !== key || s.error) return null;
    if (ok()) return Date.now() - t0;
    await sleep(100);
  }
  return null;
}
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;
export const segmentTrack = (t: Track, start: number | null, end: number | null): Track => {
  const playback = { ...t.playback, start, end };
  return { ...t, playback, fp: playbackFingerprint(playback) };
};

/**
 * 自動檢測（杜杜龍 2026-12-23「自訂播放器的部分是否可以正常運作」）：真的操作全站播放器一輪，量每一步有沒有成功、花多久。
 * 順序：開始播放 → 跳到中間 → 跳到快結束 → 倍速 → 只播一段（裁切）→ 放回原本的影片。
 */
export async function runChecks(track: Track, seconds: number | null, onRow: (r: CheckRow) => void): Promise<void> {
  const snap = () => engine.getSnapshot();
  const step = async (key: string, label: string, run: () => Promise<[boolean, string]>) => {
    onRow({ key, label, ok: null, detail: "測試中…" });
    const [ok, detail] = await run();
    onRow({ key, label, ok, detail });
    return ok;
  };
  const why = () => snap().error ?? "等太久，沒有動";
  engine.close();
  await sleep(200);
  const started = await step("start", "開始播放", async () => {
    void engine.request(track);
    const ms = await until(track.key, () => snap().playing && snap().position > 0.4, 25_000);
    return ms === null ? [false, why()] : [true, `按下後 ${secs(ms)}開始動`];
  });
  if (!started) return;
  const total = snap().duration || seconds || 0;
  const jump = (to: number) => async (): Promise<[boolean, string]> => {
    engine.seek(to);
    const ms = await until(track.key, () => snap().position > to + 0.4 && snap().position < to + 15, 20_000);
    return ms === null ? [false, why()] : [true, `${secs(ms)}接著播`];
  };
  await step("mid", "跳到影片中間", jump(total / 2));
  if (total > 40) await step("tail", "跳到快結束的地方", jump(total - 20));
  await step("rate", "倍速播放", async () => {
    engine.seek(total / 3);
    await until(track.key, () => snap().position > total / 3 + 0.4 && snap().position < total / 3 + 15, 20_000);
    const old = snap().rate;
    while (snap().rate !== 2) engine.cycleRate();
    await sleep(600);
    const p0 = snap().position;
    const t0 = Date.now();
    await sleep(4000);
    const speed = (snap().position - p0) / ((Date.now() - t0) / 1000);
    while (snap().rate !== old) engine.cycleRate();
    return [speed > 1.5, `選 2 倍，實際約 ${Math.max(0, speed).toFixed(1)} 倍`];
  });
  await step("cut", "只播一段（裁切）", async () => {
    const from = Math.floor(total / 4);
    void engine.request(segmentTrack(track, from, from + 4));
    const ms = await until(track.key, () => snap().segmentEnded, 30_000);
    const at = snap().position;
    return ms === null ? [false, why()] : [Math.abs(at - (from + 4)) < 1.5, `從第 ${from} 秒播到第 ${Math.round(at)} 秒自動停`];
  });
  void engine.request(track);
}
