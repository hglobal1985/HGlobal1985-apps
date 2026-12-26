/**
 * 剪 50 秒（網頁版）：在這支手機或電腦上直接剪，只讀那一段、壓成 720p，約 10 MB，原本的影片不會上傳。
 * 剪出來的檔案：播放資訊在最前面、每 1 秒一張完整的畫面，手機一收到開頭就能播。
 */
import { OPENER_COVER, OPENER_HUSH, OPENER_VIDEO, openerSize } from "@shared/openers.ts";
import type { OpenTape, Piece, Tape } from "./cutter-types.ts";

export type { Piece, Tape };
export const canCut = (): boolean => "VideoEncoder" in globalThis && "VideoDecoder" in globalThis;
const OLD = "這個瀏覽器太舊，不能剪影片。請更新手機，或改用電腦的 Chrome";
const FORMAT = "這個瀏覽器打不開這種影片。iPhone 拍的請用 iPhone 或 Mac 的 Safari 打開這一頁，或先存成一般的 MP4 再選";

type Canvas = HTMLCanvasElement | OffscreenCanvas;
/** 剪片程式比較大，選了影片才下載。 */
const tools = () => import("mediabunny");

async function toFile(cv: Canvas, quality: number): Promise<Blob> {
  const as = (type: string) => ("convertToBlob" in cv ? cv.convertToBlob({ type, quality }) : new Promise<Blob | null>((ok) => cv.toBlob(ok, type, quality)));
  const webp = await as("image/webp");
  // Safari 存不出 WebP，會偷偷給 PNG（很大）：改存 JPEG。
  const out = webp?.type === "image/webp" ? webp : await as("image/jpeg");
  if (!out) throw new Error("這支影片的畫面存不下來，請換一支試試");
  return out;
}
/** 畫面有多亮（0～255）：淡入前的全黑畫面不能當封面。 */
function light(cv: Canvas): number {
  const small = Object.assign(document.createElement("canvas"), { width: 16, height: 9 });
  const g = small.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(cv, 0, 0, 16, 9);
  const d = g.getImageData(0, 0, 16, 9).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11;
  return sum / (16 * 9);
}

export const openTape: OpenTape = async (file) => {
  if (!canCut()) throw new Error(OLD);
  const m = await tools();
  const input = new m.Input({ source: new m.BlobSource(file), formats: [m.MP4, m.QTFF, m.WEBM, m.MATROSKA, m.MPEG_TS] });
  const video = await input.getPrimaryVideoTrack().catch(() => null);
  if (!video || !(await video.canDecode())) {
    input.dispose();
    throw new Error(FORMAT);
  }
  const [w, h, first, last, sound] = await Promise.all([video.getDisplayWidth(), video.getDisplayHeight(), video.getFirstTimestamp(), video.computeDuration(), input.getPrimaryAudioTrack().catch(() => null)]);
  const zero = Math.max(0, first);
  const size = openerSize(w, h);

  async function cover(from: number, to: number): Promise<Blob> {
    const sink = new m.CanvasSink(video!, { width: Math.round(Math.min(OPENER_COVER, w)) });
    let best: Canvas | null = null;
    // 封面就是第一格，開始播的時候才不會跳一下；全黑才往後找。
    for (const t of [0, 0.5, 1, 2, 4]) {
      const f = from + t < to ? await sink.getCanvas(zero + from + t) : null;
      if (!f) continue;
      best ??= f.canvas;
      if (light(f.canvas) > 20) return toFile(f.canvas, 0.82);
    }
    if (!best) throw new Error(FORMAT);
    return toFile(best, 0.82);
  }
  return {
    long: last - zero,
    async frames(at, wide, each) {
      const sink = new m.CanvasSink(video, { width: wide });
      let i = 0;
      for await (const f of sink.canvasesAtTimestamps(at.map((t) => zero + t))) {
        if (f) each(i, URL.createObjectURL(await toFile(f.canvas, 0.7)));
        i += 1;
      }
    },
    async loud(from, to) {
      if (!sound || !(await sound.canDecode())) return null;
      const { step } = OPENER_HUSH;
      const sums = Array.from({ length: Math.ceil((to - from) / step) }, () => ({ sum: 0, n: 0 }));
      for await (const s of new m.AudioSampleSink(sound).samples(zero + from, zero + to)) {
        // 兩個聲道都要看：有的影片聲音只錄在其中一邊。
        for (let ch = 0; ch < Math.min(2, s.numberOfChannels); ch++) {
          const how = { planeIndex: ch, format: "f32-planar" } as const;
          const wave = new Float32Array(s.allocationSize(how) / 4);
          s.copyTo(wave, how);
          const start = s.timestamp - zero - from;
          for (let k = 0; k < wave.length; k++) {
            const at = sums[Math.floor((start + k / s.sampleRate) / step)];
            if (at) (at.sum += wave[k]! ** 2), (at.n += 1);
          }
        }
        s.close();
      }
      return sums.map((x) => (x.n ? Math.sqrt(x.sum / x.n) : 0));
    },
    async cut(from, to, { onProgress, signal } = {}) {
      const target = new m.BufferTarget();
      const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: "in-memory" }), target });
      const job = await m.Conversion.init({
        input, output, tracks: "primary", trim: { start: zero + from, end: zero + to },
        // 拍攝地點、手機型號這些不要跟著放到網站上。
        tags: {}, showWarnings: false,
        // 聲音本來就是手機聽得懂的格式就原樣放進去（差不到 0.05 秒聽不出來），不用再壓一次。
        copy: { shiftTolerance: 0.05 },
        video: { ...size, fit: "fill", codec: "avc", quality: new m.Quality({ bitrate: OPENER_VIDEO.bits }), frameRate: OPENER_VIDEO.fps, keyFrameInterval: OPENER_VIDEO.keyEvery, forceTranscode: true, allowTransformationMetadata: false },
        audio: { codec: "aac" },
      });
      if (!job.isValid || !job.utilizedTracks.some((t) => t.type === "video")) throw new Error(FORMAT);
      const stop = () => void job.cancel();
      signal?.addEventListener("abort", stop);
      job.onProgress = (r) => onProgress?.(Math.min(1, r));
      try {
        signal?.throwIfAborted();
        await job.execute();
      } finally {
        signal?.removeEventListener("abort", stop);
      }
      const out = new Blob([target.buffer!], { type: "video/mp4" });
      return { file: out, cover: await cover(from, to), ...size, seconds: to - from, mute: !!sound && !job.utilizedTracks.some((t) => t.type === "audio") };
    },
    close: () => input.dispose(),
  };
};
