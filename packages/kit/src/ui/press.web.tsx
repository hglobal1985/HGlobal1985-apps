/**
 * 所有「可以按的東西」的底（網頁版）。說明看 press.tsx。
 * 原廠的 Pressable 會把整套手勢程式帶進第一包，所以自己寫：點、長按、鍵盤，我們只用到這三樣。
 */
import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { StyleSheet, View } from "react-native";
import { feel } from "../feel/feel.ts";
import { go, warmPage } from "../layers/go.ts";
import type { PressProps } from "./press-types.ts";

const S = StyleSheet.create({ on: { cursor: "pointer", touchAction: "manipulation" } as object, off: { cursor: "auto" } });
/** 按著多久算長按；手指移開超過幾點就不算（他是要捲動）。 */
const LONG_MS = 500;
const MOVED = 10;

/** 清單還在滑，手指碰一下是要它停，不是要點那一列：剛捲過這麼久以內碰的不算。 */
const CALM_MS = 350;
const slid = { at: -1e4, by: -1e4, box: null as Node | null };
if (typeof window !== "undefined") {
  const how = { capture: true, passive: true } as const;
  // 正在用鍵盤走（按過 Tab）才畫焦點的黃框；手指、滑鼠一按就收起來（theme/kit.css）。
  const root = document.documentElement;
  window.addEventListener("keydown", (e) => e.key === "Tab" && root.setAttribute("data-keys", ""), how);
  window.addEventListener("pointerdown", () => root.removeAttribute("data-keys"), how);
  window.addEventListener("touchmove", () => (slid.by = performance.now()), how);
  // 只算手指滑出來的：程式自己捲的、輸入框裡的字太長自己捲的都不算。
  window.addEventListener("scroll", (e) => performance.now() - slid.by < 3000 && !/^(INPUT|TEXTAREA)$/.test((e.target as Element).tagName) && Object.assign(slid, { at: performance.now(), box: e.target }), how);
}
const sliding = (e: PointerEvent): boolean => e.pointerType === "touch" && performance.now() - slid.at < CALM_MS && !!slid.box?.contains(e.currentTarget as Node);

/** 縮一下由樣式表做（theme/kit.css 的 [data-press]）：手指一碰到就縮，不用等程式。 */
export function Press({ children, style, onPress, href, squeeze = "button", sound = "tap", label, role = href ? "link" : "button", disabled, onPressIn, onPressOut, onLongPress, delayLongPress, tabIndex, ...rest }: PressProps) {
  const hold = useRef({ timer: 0 as unknown as ReturnType<typeof setTimeout>, x: 0, y: 0, done: false });
  const stop = () => clearTimeout(hold.current.timer);
  useEffect(() => () => clearTimeout(hold.current.timer), []);
  const up = (e: PointerEvent) => {
    stop();
    onPressOut?.(e as never);
  };
  const events = {
    onClick(e: MouseEvent) {
      e.stopPropagation();
      // 剛剛是長按：放開手指不算點一下。
      if (disabled || hold.current.done) return e.preventDefault();
      // 按著 Ctrl／⌘ 點連結＝開新分頁，交給瀏覽器。
      if (href && (e.metaKey || e.ctrlKey || e.shiftKey)) return;
      // 按鈕放在可以點的一列裡面：不擋的話，瀏覽器會照外面那個連結跳走。
      if (href || (e.target as Element | null)?.closest?.("a[href]")) e.preventDefault();
      feel(sound);
      onPress?.();
      if (href) go(href);
    },
    onPointerDown(e: PointerEvent) {
      stop();
      hold.current.done = sliding(e);
      if (disabled || e.button || hold.current.done) return;
      if (href) void warmPage(href);
      onPressIn?.(e as never);
      if (!onLongPress) return;
      const timer = setTimeout(() => {
        hold.current.done = true;
        onLongPress(e as never);
      }, delayLongPress ?? LONG_MS);
      hold.current = { timer, x: e.clientX, y: e.clientY, done: false };
    },
    onPointerUp: up,
    onPointerCancel: up,
    // 不是瀏覽器本來就會按的東西（分頁鈕、勾選…）：Enter、空白鍵也要能按。
    onKeyDown(e: KeyboardEvent<HTMLElement>) {
      if (disabled || e.repeat || e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ") || /^(A|BUTTON)$/.test(e.currentTarget.tagName)) return;
      e.preventDefault();
      e.currentTarget.click();
    },
    ...(onLongPress && {
      onPointerMove: (e: PointerEvent) => Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > MOVED && stop(),
      onContextMenu: (e: MouseEvent) => e.preventDefault(),
    }),
  };
  return (
    <View
      {...rest}
      {...({ href, dataSet: squeeze === "none" || disabled ? undefined : { press: squeeze }, ...events } as object)}
      role={role}
      aria-label={label}
      aria-disabled={disabled || undefined}
      tabIndex={tabIndex ?? (disabled ? -1 : 0)}
      style={[disabled ? S.off : S.on, style]}
    >
      {children}
    </View>
  );
}
export type { PressProps } from "./press-types.ts";
