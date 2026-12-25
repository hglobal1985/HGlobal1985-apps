/** 圖片（網頁版）。說明看 img.tsx、參數看 img-types.ts。 */
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { ImgFallback } from "./img-fallback.tsx";
import type { ImgProps } from "./img-types.ts";
import { sized, widthFor, ytThumb } from "./media-url.ts";

export function Img({ src, w = 320, ratio, fill, fit = "cover", radius, fallback = "app", clear, tiny, children, style, ...rest }: ImgProps) {
  const { c } = useTheme();
  const [bad, setBad] = useState<string | null>(null);
  const lost = !src || bad === src;
  return (
    <View
      style={[
        fill ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } : { width: "100%", aspectRatio: ratio },
        { overflow: "hidden", borderRadius: radius, backgroundColor: clear || (lost && fallback === "none") ? undefined : c.surfaceMuted },
        tiny && !lost ? ({ backgroundImage: `url("${tiny}")`, backgroundSize: "cover", backgroundPosition: "center" } as object) : null,
        style,
      ]}
    >
      {lost ? fallback === "app" ? <ImgFallback /> : fallback === "none" ? null : fallback : <Pic key={src} src={src} w={w} fit={fit} onLost={() => setBad(src)} {...rest} />}
      {children}
    </View>
  );
}

function Pic({ src, w, fit, alt = "", eager, avatar, focus, onLost }: { src: string; w: number; fit: "cover" | "contain"; onLost: () => void } & Pick<ImgProps, "alt" | "eager" | "avatar" | "focus">) {
  // 縮小版拿不到就換原圖再試一次，還是不行才放預設圖。
  const [whole, setWhole] = useState(false);
  const small = ytThumb(sized(src, widthFor(w, window.devicePixelRatio || 1, avatar)), w);
  const [ready, setReady] = useState(false);
  const look = useCallback((el: HTMLImageElement | null) => {
    // 已經在快取裡的圖：直接顯示，不要再淡入一次。
    if (el?.complete && el.naturalWidth) setReady(true);
  }, []);
  return (
    <img
      ref={look}
      src={whole ? src : small}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={eager ? "high" : undefined}
      draggable={false}
      referrerPolicy="no-referrer-when-downgrade"
      data-img=""
      onLoad={(e) => {
        // YouTube 沒有這張封面時會給一張 120×90 的灰圖，不算壞掉，所以另外認。
        if (e.currentTarget.naturalWidth <= 120 && /ytimg/.test(small) && w > 120) return onLost();
        setReady(true);
      }}
      onError={() => (whole || small === src ? onLost() : setWhole(true))}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: fit, objectPosition: focus, opacity: ready ? 1 : 0 }}
    />
  );
}
export type { ImgProps } from "./img-types.ts";
