/** 用瀏覽器錄音。iPhone 只錄得出 MP4，優先用它：每一種手機都播得出來。 */
import type { StartRecord } from "./record-types.ts";

const KINDS = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"];
export const canRecord = (): boolean => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
const two = (n: number) => String(n).padStart(2, "0");

export const startRecord: StartRecord = async () => {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }).catch(() => {
    throw new Error("沒有麥克風的權限，請到瀏覽器設定打開再試一次");
  });
  const type = KINDS.find((k) => MediaRecorder.isTypeSupported(k)) ?? "";
  const rec = new MediaRecorder(mic, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => void (e.data.size && parts.push(e.data));
  const ear = new AudioContext();
  const look = ear.createAnalyser();
  look.fftSize = 256;
  ear.createMediaStreamSource(mic).connect(look);
  void ear.resume().catch(() => undefined); // iPhone 等過「允許麥克風」以後，它一開始是停著的，音量條不會動
  const wave = new Uint8Array(look.fftSize);
  const off = () => {
    for (const t of mic.getTracks()) t.stop();
    void ear.close().catch(() => undefined);
  };
  rec.start(1000); // 每秒收一次：中途當機也只少最後一秒
  return {
    level: () => {
      look.getByteTimeDomainData(wave);
      return Math.min(1, Math.max(...wave.map((v) => Math.abs(v - 128))) / 90);
    },
    cancel: () => {
      rec.onstop = null;
      if (rec.state !== "inactive") rec.stop();
      off();
    },
    stop: () =>
      new Promise((ok) => {
        const end = () => {
          off();
          const mime = (rec.mimeType || type || "audio/webm").split(";")[0]!;
          const file = new Blob(parts, { type: mime });
          const d = new Date();
          const uri = URL.createObjectURL(file);
          ok({ file, type: mime, size: file.size, name: `錄音 ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}.${mime.includes("mp4") ? "m4a" : "weba"}`, uri, forget: () => URL.revokeObjectURL(uri) });
        };
        rec.onstop = end;
        // 來電、被別的 App 搶走麥克風時，它自己已經停了：錄到的照樣交出去。
        if (rec.state === "inactive") end();
        else rec.stop();
      }),
  };
};
