/** 所有「可以按的東西」的底（網頁版）。說明看 press.tsx。 */
import { router } from "expo-router";
import { Pressable } from "react-native";
import { feel } from "../feel/feel.ts";
import type { PressProps } from "./press-types.ts";

/** 縮一下由樣式表做（theme/kit.css 的 [data-press]）：手指一碰到就縮，不用等程式。 */
export function Press({ children, style, onPress, href, squeeze = "button", sound = "tap", label, role = href ? "link" : "button", disabled, onPressIn, ...rest }: PressProps) {
  const go = (e?: unknown) => {
    const ev = (e as { nativeEvent?: MouseEvent } | undefined)?.nativeEvent;
    // 按著 Ctrl／⌘ 點連結＝開新分頁，交給瀏覽器。
    if (href && ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey)) return;
    if (href) ev?.preventDefault();
    feel(sound);
    onPress?.();
    if (href) router.push(href as never);
  };
  return (
    <Pressable
      {...rest}
      {...({ href, dataSet: squeeze === "none" || disabled ? undefined : { press: squeeze } } as object)}
      role={role}
      aria-label={label}
      disabled={disabled}
      onPress={go as () => void}
      onPressIn={(e) => {
        if (href) router.prefetch(href as never);
        onPressIn?.(e);
      }}
      style={style}
    >
      {children}
    </Pressable>
  );
}
export type { PressProps } from "./press-types.ts";
