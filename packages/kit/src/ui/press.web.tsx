/** 所有「可以按的東西」的底（網頁版）。說明看 press.tsx。 */
import { Pressable } from "react-native";
import { feel } from "../feel/feel.ts";
import { go, warmPage } from "../layers/go.ts";
import type { PressProps } from "./press-types.ts";

/** 縮一下由樣式表做（theme/kit.css 的 [data-press]）：手指一碰到就縮，不用等程式。 */
export function Press({ children, style, onPress, href, squeeze = "button", sound = "tap", label, role = href ? "link" : "button", disabled, onPressIn, ...rest }: PressProps) {
  const act = (e?: unknown) => {
    const ev = (e as { nativeEvent?: MouseEvent } | undefined)?.nativeEvent;
    // 按著 Ctrl／⌘ 點連結＝開新分頁，交給瀏覽器。
    if (href && ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey)) return;
    // 按鈕放在可以點的一列裡面：不擋的話，瀏覽器會照外面那個連結跳走。
    if (href || (ev?.target as Element | null)?.closest?.("a[href]")) ev?.preventDefault();
    feel(sound);
    onPress?.();
    if (href) go(href);
  };
  return (
    <Pressable
      {...rest}
      {...({ href, dataSet: squeeze === "none" || disabled ? undefined : { press: squeeze } } as object)}
      role={role}
      aria-label={label}
      disabled={disabled}
      onPress={act as () => void}
      onPressIn={(e) => {
        if (href) void warmPage(href);
        onPressIn?.(e);
      }}
      style={style}
    >
      {children}
    </Pressable>
  );
}
export type { PressProps } from "./press-types.ts";
