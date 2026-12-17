import Ionicons from "@expo/vector-icons/Ionicons";
import { createElement, useEffect, useRef, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { unstable_createElement } from "react-native-web";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ControlsBar } from "@/features/player/controls-bar";
import { nextRate } from "@/features/player/time-format";
import { useViewerCaptions, type ViewerCaptions } from "@/features/player/viewer-captions";
import { useBackToClose } from "@/lib/back-close";
import { useDimLayer } from "@/ui/dim-backdrop";
import { AppText } from "@/ui/text";

/**
 * 儲存櫃的 YouTube 影片檢視（網頁版；杜杜龍 2026-12-16）。
 * **不可讓人點到 YouTube 自己的介面**（杜杜龍 2026-12-16 回報：設成私密的影片，播放器裡仍然按得到 YouTube 的「複製連結」，原始網址就外流了）：
 * - YouTube 自帶的控制列關掉（controls=0），影片整塊不接受任何點擊（pointerEvents: none），所以標題、頻道、複製連結、YouTube 標誌、更多影片都按不到。
 * - 播放、暫停、時間軸、倍數、倒退／快轉 10 秒、全螢幕一律用下方的行動大學控制列 ControlsBar（和課程教材、儲存櫃影片同一條），用訊息遙控 YouTube。
 * - 全螢幕是把「影片＋控制列」整塊放大，不是 YouTube 自己的全螢幕（那會把它的介面帶回來）。
 * 右上 ✕ 關閉；瀏覽器／手機「上一頁」＝關閉。
 */
export function YouTubeViewer({ videoId, title, onClose, captions }: { videoId: string; title?: string; onClose: () => void; /** CC 字幕（杜杜龍 2026-12-17）。 */ captions?: ViewerCaptions | null }) {
  useDimLayer();
  useBackToClose(onClose);
  const ins = useSafeAreaInsets();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [s, setS] = useState({ playing: false, loading: true, position: 0, total: 0, rate: 1 });
  const send = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || typeof ev.data !== "string") return;
      try {
        const d = JSON.parse(ev.data) as { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number; playbackRate?: number } | number };
        // YouTube 只回報有變的欄位：狀態 1＝播放中、2＝暫停、3＝緩衝、0＝播完、-1／5＝還沒開始。
        const info = typeof d.info === "object" && d.info ? d.info : {};
        const state = d.event === "onStateChange" && typeof d.info === "number" ? d.info : info.playerState;
        setS((x) => ({
          playing: typeof state === "number" ? state === 1 || state === 3 : x.playing,
          loading: typeof state === "number" ? state === 3 : x.loading && typeof info.currentTime !== "number",
          position: typeof info.currentTime === "number" ? info.currentTime : state === 0 ? 0 : x.position,
          total: typeof info.duration === "number" && info.duration > 0 ? info.duration : x.total,
          rate: typeof info.playbackRate === "number" ? info.playbackRate : x.rate,
        }));
      } catch {
        /* 不是播放器的訊息 */
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const cap = useViewerCaptions(captions, s.position);
  const toggle = () => send(s.playing ? "pauseVideo" : "playVideo");
  const seek = (sec: number) => {
    const t = Math.max(0, s.total ? Math.min(s.total - 1, sec) : sec);
    send("seekTo", [t, true]);
    setS((x) => ({ ...x, position: t }));
  };
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void box.current?.requestFullscreen?.().catch(() => undefined);
  };
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&autoplay=1&playsinline=1&controls=0&disablekb=1&fs=0&rel=0&modestbranding=1&iv_load_policy=3&origin=${encodeURIComponent(location.origin)}`;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }} {...({ dataSet: { noPullRefresh: "" } } as object)}>
        {createElement(
          "div",
          { ref: box, onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(), style: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0, backgroundColor: "#000" } },
          <View style={{ flex: 1, minHeight: 0 }}>
            {unstable_createElement("iframe", {
              ref: frame,
              src,
              title: "影片",
              tabIndex: -1,
              allow: "autoplay; encrypted-media",
              referrerPolicy: "strict-origin-when-cross-origin",
              onLoad: () => {
                frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
                send("playVideo");
              },
              style: { width: "100%", height: "100%", border: 0, pointerEvents: "none" },
            })}
            {/* 透明擋板：蓋住整支影片，點一下＝播放／暫停（點不到 YouTube 自己的任何按鈕與連結）。 */}
            <Pressable accessibilityRole="button" accessibilityLabel={s.playing ? "暫停" : "播放"} onPress={toggle} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
              {s.playing ? null : <Ionicons name="play-circle" size={84} color="rgba(255,255,255,0.92)" />}
            </Pressable>
            {cap.overlay}
          </View>,
          <View style={{ paddingBottom: ins.bottom }}>
            <ControlsBar playing={s.playing} loading={s.loading} position={s.position} total={s.total} rate={s.rate} onToggle={toggle} onSeek={seek} onRate={() => send("setPlaybackRate", [nextRate(s.rate)])} onSkip={(d) => seek(s.position + d)} onFullscreen={fullscreen} cc={cap.cc} />
          </View>,
        )}
        <View style={{ position: "absolute", top: ins.top + 12, left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10 }} pointerEvents="box-none">
          {title ? <AppText numberOfLines={1} style={{ flex: 1, color: "#fff", fontWeight: "800" }}>{title}</AppText> : <View style={{ flex: 1 }} />}
          <Pressable accessibilityRole="button" accessibilityLabel="關閉" onPress={onClose} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
