import { createElement, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { AppText, NoticeBox } from "@/ui";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/**
 * 行動條碼掃描器（網頁）：開後鏡頭，每 0.25 秒看一次畫面裡有沒有 QR Code。
 * 瀏覽器內建辨識（BarcodeDetector）有就用；沒有（iPhone Safari）才下載 jsQR 來辨識。離開畫面一定關掉鏡頭。
 */
export function QrScanner({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cb = useRef(onCode);
  cb.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let alive = true;
    let last = "";
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setErr("這個瀏覽器不能開相機。請改用手機的相機 App 直接掃對方的行動條碼。");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        return setErr("沒有相機權限。請允許行動大學使用相機，或改用手機的相機 App 直接掃對方的行動條碼。");
      }
      if (!alive) return stream.getTracks().forEach((t) => t.stop());
      // 鏡頭用標準一倍、不放大（杜杜龍 2026-12-18）：手機支援變焦就設回 1 倍（最小值大於 1 就用最小值）；畫面完整顯示不裁切（objectFit contain）。
      const track = stream.getVideoTracks()[0];
      const zc = (track?.getCapabilities?.() as { zoom?: { min: number } } | undefined)?.zoom;
      if (track && zc) await track.applyConstraints({ advanced: [{ zoom: Math.max(zc.min, 1) } as MediaTrackConstraintSet] }).catch(() => undefined);
      const v = video.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const native = BD ? new BD({ formats: ["qr_code"] }) : null;
      const jsqr = native ? null : (await import("jsqr")).default;
      const canvas = document.createElement("canvas");
      const hit = (textValue: string) => {
        if (!textValue || textValue === last) return;
        last = textValue;
        setTimeout(() => (last = ""), 3000); // 同一個條碼 3 秒內不重複回報
        cb.current(textValue);
      };
      timer = setInterval(() => {
        if (!alive || v.readyState < 2 || !v.videoWidth) return;
        if (native) return void native.detect(v).then((r) => r[0] && hit(r[0].rawValue)).catch(() => undefined);
        const scale = Math.min(1, 640 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        const g = canvas.getContext("2d", { willReadFrequently: true });
        if (!g || !jsqr) return;
        g.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = g.getImageData(0, 0, canvas.width, canvas.height);
        const r = jsqr(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        if (r?.data) hit(r.data);
      }, 250);
    })().catch(() => setErr("相機打不開，請再試一次。"));
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  if (err) return <NoticeBox tone="warning" text={err} />;
  return (
    <View style={{ alignItems: "center", gap: 12 }}>
      <View style={{ width: "100%", maxWidth: 360, aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "#000000" }}>
        {createElement("video", { ref: video, playsInline: true, muted: true, style: { width: "100%", height: "100%", objectFit: "contain" } })}
        <View pointerEvents="none" style={{ position: "absolute", left: "15%", top: "15%", width: "70%", height: "70%", borderWidth: 3, borderColor: "#FFFFFF", borderRadius: 16 }} />
      </View>
      <AppText tone="muted" style={{ textAlign: "center" }}>把對方的行動條碼放進白色框裡，掃到會自動加好友。</AppText>
    </View>
  );
}
