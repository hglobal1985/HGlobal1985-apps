/** 掃行動條碼：開後鏡頭，每 0.25 秒看一次畫面裡有沒有條碼。離開畫面一定關掉鏡頭。 */
import { createElement, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { EmptyState, Text } from "@kit/ui";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
const NO_CAMERA = "也可以用手機的相機直接掃對方的行動條碼，或在下面輸入他的會員編號。";
export default function Scan({ onCode, help = NO_CAMERA }: { onCode: (text: string) => void; /** 相機打不開時的說明。 */ help?: string }) {
  const { c, sp } = useTheme();
  const video = useRef<HTMLVideoElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cb = useRef(onCode);
  cb.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const last = { text: "", at: 0 };
    const hit = (text: string) => {
      // 同一個條碼三秒內不重複回報。
      if (!text || (text === last.text && Date.now() - last.at < 3000)) return;
      Object.assign(last, { text, at: Date.now() });
      cb.current(text);
    };
    const start = async () => {
      if (!(navigator.mediaDevices as MediaDevices | undefined)) return setErr("這個瀏覽器不能開相機");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        return setErr("沒有相機的使用權限");
      }
      if (!alive) return stream.getTracks().forEach((t) => t.stop());
      // 鏡頭用標準一倍、不放大（杜杜龍 2026-12-18）：有些手機一開就是放大的。
      const track = stream.getVideoTracks()[0];
      const zoom = (track?.getCapabilities?.() as { zoom?: { min: number } } | undefined)?.zoom;
      if (track && zoom) await track.applyConstraints({ advanced: [{ zoom: Math.max(zoom.min, 1) } as MediaTrackConstraintSet] }).catch(() => undefined);
      const v = video.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      // 瀏覽器自己會認條碼就用它的；iPhone 不會，才下載辨識的程式。
      const Built = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const native = Built ? new Built({ formats: ["qr_code"] }) : null;
      const jsqr = native ? null : (await import("jsqr")).default;
      const canvas = document.createElement("canvas");
      const look = async () => {
        if (v.readyState < 2 || !v.videoWidth) return;
        if (native) return hit((await native.detect(v))[0]?.rawValue ?? "");
        const scale = Math.min(1, 640 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        const g = canvas.getContext("2d", { willReadFrequently: true });
        if (!g || !jsqr) return;
        g.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = g.getImageData(0, 0, canvas.width, canvas.height);
        hit(jsqr(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? "");
      };
      const again = () => {
        if (alive) timer = setTimeout(() => void look().catch(() => undefined).then(again), 250);
      };
      again();
    };
    void start().catch(() => setErr("相機打不開"));
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  if (err) return <EmptyState compact icon="camera-outline" title={err} body={help} />;
  return (
    <View style={{ alignItems: "center", gap: sp(10) }}>
      <View style={{ width: "100%", maxWidth: 360, aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: c.ink }}>
        {createElement("video", { ref: video, playsInline: true, muted: true, style: { width: "100%", height: "100%", objectFit: "contain" } })}
        <View style={{ position: "absolute", left: "15%", top: "15%", width: "70%", height: "70%", borderWidth: 3, borderColor: c.onInk, borderRadius: 16 }} />
      </View>
      <Text tone="muted" center>
        把對方的行動條碼放進白色框裡
      </Text>
    </View>
  );
}
