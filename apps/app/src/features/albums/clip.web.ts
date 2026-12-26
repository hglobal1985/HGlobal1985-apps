/**
 * 相簿短片（網頁版）：在自己的手機上壓小再上傳，不用付費的影片服務。太長的只取前面那一段，不請會員自己剪。
 * 先用後台開場短影音那支剪片程式（要放短片才下載）：不用從頭播一遍，出來一定是每一支手機都能播的 MP4。
 * 瀏覽器太舊、或打不開這種影片，才一邊播一邊錄（要的時間和影片一樣長）；連錄都不會的，夠小的 MP4 直接傳原檔。
 */
import type { Clip, ClipMax } from "./clip.ts";

export type { Clip, ClipMax };
const KINDS = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
/** 短邊 720；一秒最多 250 萬位元（60 秒約 19 MB）。 */
const SHORT = 720;
const RATE = 2_500_000;
const MB = 1024 * 1024;
const wait = (on: HTMLVideoElement, name: string, ms: number) =>
  new Promise<boolean>((ok) => {
    on.addEventListener(name, () => ok(true), { once: true });
    on.addEventListener("error", () => ok(false), { once: true });
    setTimeout(() => ok(false), ms);
  });
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

const fits = (file: Blob, max: ClipMax): void => {
  if (file.size > max.mb * MB) throw new Error(`壓完還有 ${(file.size / MB).toFixed(0)} MB，最大 ${max.mb} MB，請先剪短`);
};
export async function clipOf(file: Blob, max: ClipMax, tick: (part: number) => void): Promise<Clip> {
  const done = (await cutOf(file, max, tick)) ?? (await playOf(file, max, tick));
  fits(done.file, max);
  return done;
}
/** 直接剪、直接壓。做不到就回 null，換下一種做法。 */
async function cutOf(file: Blob, max: ClipMax, tick: (part: number) => void): Promise<Clip | null> {
  const { canCut, openTape } = await import("../admin/openers/cutter");
  if (!canCut()) return null;
  const tape = await openTape(file).catch(() => null);
  if (!tape) return null;
  try {
    const to = Math.min(max.sec, tape.long);
    const x = await tape.cut(0, to, { onProgress: tick });
    // 本來有聲音、這個瀏覽器卻放不進去：改用錄的，聲音才會在。
    return x.mute ? null : { file: x.file, still: x.cover, seconds: Math.max(1, Math.round(x.seconds)), short: tape.long > max.sec + 0.5 };
  } catch {
    return null;
  } finally {
    tape.close();
  }
}
async function playOf(file: Blob, max: ClipMax, tick: (part: number) => void): Promise<Clip> {
  const url = URL.createObjectURL(file);
  const v = Object.assign(document.createElement("video"), { playsInline: true, preload: "auto", src: url });
  try {
    if (!(await wait(v, "loadeddata", 10_000)) || !v.videoWidth) throw new Error("這支影片打不開，請換成 MP4 或 MOV");
    const long = v.duration;
    if (!Number.isFinite(long) || long <= 0) throw new Error("讀不到影片有多長，請換一支");
    const short = long > max.sec + 0.5;
    const to = Math.min(long, max.sec);
    const still = await stillOf(v);
    const small = await record(v, to, tick);
    // 錄不了的瀏覽器，或錄完反而比較大：原檔放得下、又是大家都打得開的 MP4 就直接用。
    const own = !short && file.type === "video/mp4" && file.size <= max.mb * MB ? file : null;
    const best = small && own && own.size < small.size ? own : (small ?? own);
    if (!best) throw new Error("這個瀏覽器不能壓影片，請改用電腦或手機的 Chrome 上傳");
    return { file: best, still, seconds: Math.max(1, Math.round(to)), short };
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}
/** 封面：往後一點點的那一格（第一格常常是黑的）。 */
async function stillOf(v: HTMLVideoElement): Promise<Blob> {
  const at = wait(v, "seeked", 5000);
  v.currentTime = Math.min(0.5, v.duration / 2);
  await at;
  const by = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight));
  const box = Object.assign(document.createElement("canvas"), { width: Math.round(v.videoWidth * by), height: Math.round(v.videoHeight * by) });
  box.getContext("2d")!.drawImage(v, 0, 0, box.width, box.height);
  const pic = await new Promise<Blob | null>((ok) => box.toBlob(ok, "image/jpeg", 0.85));
  if (!pic) throw new Error("這支影片打不開，請換一支");
  return pic;
}
/** 一邊播一邊錄（不出聲）；瀏覽器不會錄就回 null。 */
async function record(v: HTMLVideoElement, to: number, tick: (part: number) => void): Promise<Blob | null> {
  const kind = typeof MediaRecorder === "undefined" ? undefined : KINDS.find((k) => MediaRecorder.isTypeSupported(k));
  if (!kind || typeof HTMLCanvasElement.prototype.captureStream !== "function") return null;
  const by = Math.min(1, SHORT / Math.min(v.videoWidth, v.videoHeight));
  const box = Object.assign(document.createElement("canvas"), { width: even(v.videoWidth * by), height: even(v.videoHeight * by) });
  const g = box.getContext("2d")!;
  const stream = box.captureStream(30);
  let sound: AudioContext | null = null;
  try {
    // 聲音接到錄音那一頭，不接喇叭，所以壓的時候不會出聲。
    sound = new AudioContext();
    const line = sound.createMediaStreamDestination();
    sound.createMediaElementSource(v).connect(line);
    for (const t of line.stream.getAudioTracks()) stream.addTrack(t);
    await sound.resume();
  } catch {
    v.muted = true; // 接不到聲音也照樣錄，變成沒有聲音的短片
  }
  const rec = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: RATE, audioBitsPerSecond: 96_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => void (e.data.size && parts.push(e.data));
  const done = new Promise<boolean>((ok) => {
    rec.onstop = () => ok(true);
    rec.onerror = () => ok(false);
  });
  let on = true;
  let full: () => void = () => undefined;
  const enough = new Promise<void>((ok) => void (full = ok));
  const draw = () => {
    if (!on) return;
    if (v.currentTime >= to) return full();
    g.drawImage(v, 0, 0, box.width, box.height);
    tick(Math.min(1, v.currentTime / to));
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(draw);
    else requestAnimationFrame(draw);
  };
  try {
    v.currentTime = 0;
    const end = wait(v, "ended", (to + 15) * 1000);
    rec.start(1000);
    await v.play();
    draw();
    await Promise.race([end, enough]);
  } catch {
    return null;
  } finally {
    on = false;
    v.pause();
    if (rec.state !== "inactive") rec.stop();
    void sound?.close();
  }
  return (await done) && parts.length ? new Blob(parts, { type: kind.split(";")[0]! }) : null;
}
