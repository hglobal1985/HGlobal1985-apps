import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { FEEDBACK_AUDIO_SEC } from "@/api/client";

type Rec = { blob: Blob; type: "webm" | "mp4"; sec: number };

/**
 * 問題回報的錄音（杜杜龍 2026-12-15：語音說明要連同錄音一起存，避免文字辨識錯誤）。
 * 網頁版用瀏覽器內建錄音（第一次會跳「允許使用麥克風」）；最長 FEEDBACK_AUDIO_SEC 秒，到了自動停。
 * 不同時開語音辨識（Android 同時用兩個麥克風會失敗）：文字由伺服器收到錄音後自動轉。
 */
export function useRecorder() {
  const supported = Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  const [recording, setRecording] = useState(false);
  const [sec, setSec] = useState(0);
  const [rec, setRec] = useState<Rec | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mr = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const began = useRef(0);

  const cleanup = useCallback(() => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    mr.current = null;
  }, []);
  const stop = useCallback(() => {
    if (mr.current && mr.current.state !== "inactive") mr.current.stop();
  }, []);
  const start = useCallback(async () => {
    setError(null);
    setRec(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        const used = Math.max(1, Math.round((Date.now() - began.current) / 1000));
        const type = (r.mimeType || mime || "").includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chunks, { type: type === "mp4" ? "audio/mp4" : "audio/webm" });
        cleanup();
        setRecording(false);
        if (blob.size) setRec({ blob, type, sec: used });
      };
      mr.current = r;
      began.current = Date.now();
      setSec(0);
      setRecording(true);
      r.start();
      tick.current = setInterval(() => {
        const used = Math.round((Date.now() - began.current) / 1000);
        setSec(used);
        if (used >= FEEDBACK_AUDIO_SEC) stop();
      }, 500);
    } catch {
      cleanup();
      setRecording(false);
      setError("沒辦法使用麥克風：請在瀏覽器允許這個網站使用麥克風，或直接用打字說明。");
    }
  }, [cleanup, stop]);
  const clear = useCallback(() => setRec(null), []);
  useEffect(() => () => (stop(), cleanup()), [stop, cleanup]);
  return { supported, recording, sec, rec, error, start, stop, clear };
}
