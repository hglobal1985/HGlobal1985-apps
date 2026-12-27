/**
 * 上拉面板。打開＝把它畫出來，關掉＝不畫：
 *   {open ? <BottomSheet title="選中心" onClose={() => setOpen(false)}>…</BottomSheet> : null}
 * 按返回、點旁邊、按「關閉」、抓灰色膠囊往下拉，都會先滑下去再叫 onClose。鍵盤打開時自動貼著鍵盤。
 */
import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, ScrollView, type ScrollViewInstance, View } from "react-native";
import { feel } from "../feel/feel.ts";
import { useLayer } from "../layers/use-layer.ts";
import { useLayout } from "../theme/layout.ts";
import { useDeviceInsets } from "../theme/safe-area";
import { useTheme } from "../theme/theme.tsx";
import { through } from "../theme/through.ts";
import { shadow } from "../theme/tokens.ts";
import { useVisible } from "../theme/visible";
import { Button } from "./button.tsx";
import { Overlay } from "./overlay";
import { usePullShut } from "./pull-shut";
import { type Follow, useSheetMotion } from "./sheet-motion";
import { Text } from "./text.tsx";

export type BottomSheetProps = {
  onClose: () => void;
  title?: string;
  subtitle?: string;
  /** 標題右邊的東西（例如「全部清除」）。 */
  right?: ReactNode;
  children?: ReactNode;
  /** 固定在最下面、不跟著捲的東西。 */
  footer?: ReactNode;
  /** 最下面的關閉鈕；自己已經有「取消／儲存」才給 false。 */
  closeLabel?: string | false;
  /** 高度固定成幾乎滿版（留言、搜尋這種內容會一直變長的）。 */
  tall?: boolean;
  /** 內容自己會捲（裡面放 List）就給 false。 */
  scroll?: boolean;
  /** 抓著灰色膠囊往上拉：展開成完整的頁面。 */
  onExpand?: () => void;
  /** 關之前先問；回 false 就不關（EditSheet 用）。 */
  beforeClose?: () => Promise<boolean>;
  /** 內容左右、上下不留白。 */
  bare?: boolean;
  /**
   * 上面（或左邊）留給正在播的影片：面板只佔 top 以下、left 以右，不遮暗，留下來的那一塊照樣按得到；
   * 清單捲到最上面再往下拉也會收起來。開了多少一直告訴 move，影片就能跟著縮放。
   */
  beside?: { top: number; left: number; move: Follow };
};

const Dismiss = createContext<(then?: () => void) => void>((then) => then?.());
/** 面板裡面的按鈕要關掉面板：`const close = useSheetDismiss(); <Button onPress={() => close()} />`，會先滑下去。不在面板裡用就直接做。 */
export const useSheetDismiss = (): ((then?: () => void) => void) => useContext(Dismiss);

export function BottomSheet({ onClose, title, subtitle, right, children, footer, closeLabel = "關閉", tall, scroll = true, onExpand, beforeClose, bare, beside }: BottomSheetProps) {
  const { c, look, sp } = useTheme();
  const { sheetMax, large } = useLayout();
  const { height, bottom, typing } = useVisible();
  const safe = useDeviceInsets();
  const m = useSheetMotion(beside?.move);
  const list = useRef<ScrollViewInstance>(null);
  const busy = useRef(false);
  /** 打字時鍵盤已經蓋掉一半：把影片那一塊也用上。 */
  const tallest = beside ? height - (typing ? 0 : beside.top) : Math.round(height * 0.94);
  /** 拉多遠放手就收起來。 */
  const far = beside ? tallest / 3 : 70;

  const close = useCallback(
    (then?: () => void) => {
      if (busy.current) return;
      busy.current = true;
      const go = () =>
        m.leave(() => {
          busy.current = false;
          onClose();
          then?.();
        });
      if (!beforeClose) return go();
      void beforeClose().then((ok) => {
        if (ok) return go();
        busy.current = false;
        m.back();
      });
    },
    [m, onClose, beforeClose],
  );
  useLayer(true, close, { asks: !!beforeClose });

  // 要先問「存不存」的面板（表單）只能拉標題：在欄位裡上下滑不可以誤關。
  usePullShut(list, !!beside || !beforeClose, { drag: m.drag, end: (dy, v) => (dy > far || v > 0.7 ? close() : m.rest()) });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_, g) => m.drag(g.dy),
        onPanResponderRelease: (_, g) => {
          if (g.dy > far || g.vy > 0.7) close();
          else if (onExpand && (g.dy < -60 || g.vy < -0.7)) close(onExpand);
          else m.rest();
        },
        onPanResponderTerminate: () => m.rest(),
      }),
    [m, close, onExpand, far],
  );

  const pad = bare ? 0 : sp(16);
  const body = scroll ? (
    <ScrollView ref={list} {...({ dataSet: { scroll: "sheet" } } as object)} style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: bare ? 0 : sp(8), gap: sp(12) }} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
      {children}
    </ScrollView>
  ) : (
    <View style={{ flexShrink: 1, flexGrow: tall ? 1 : 0, paddingHorizontal: pad, minHeight: 0 }}>{children}</View>
  );
  return (
    <Overlay label={title} beside={!!beside}>
      <Dismiss.Provider value={close}>
        {beside ? null : (
          <Animated.View {...m.dim} style={[(m.dim as { style?: object }).style, { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }]}>
            <Pressable
              aria-label="關閉"
              role="button"
              tabIndex={-1}
              onPress={() => {
                feel("close");
                close();
              }}
              style={{ flex: 1, backgroundColor: c.dim, opacity: 0.45 }}
            />
          </Animated.View>
        )}
        <View style={[{ flex: 1, justifyContent: "flex-end", alignItems: "center", paddingBottom: bottom, paddingLeft: beside?.left }, through]}>
          <Animated.View
            {...m.panel}
            style={[
              (m.panel as { style?: object }).style,
              {
                width: "100%",
                maxWidth: beside ? undefined : sheetMax,
                maxHeight: (tall ? tallest : Math.round(height * 0.9)) + 40,
                height: tall ? tallest + 40 : undefined,
                pointerEvents: "auto",
                backgroundColor: c.surface,
                borderTopLeftRadius: look.sheet,
                borderTopRightRadius: look.sheet,
                boxShadow: shadow.sheet,
                // 彈上來會衝過頭一點點：下面多留 40 藏在螢幕外，才不會露出縫。
                marginBottom: -40,
                paddingBottom: 40 + (bottom || typing ? 0 : safe.bottom),
              },
            ]}
          >
            {/* 抓那一條、抓標題都拉得動；標題旁邊的按鈕照常按。 */}
            <View {...pan.panHandlers} style={{ touchAction: "none", cursor: "grab" } as object}>
              <View aria-hidden style={{ height: 28, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: c.track }} />
              </View>
              {title ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingHorizontal: sp(16), paddingBottom: sp(10) }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="title" role="heading">
                      {title}
                    </Text>
                    {subtitle ? (
                      <Text variant="callout" tone="muted">
                        {subtitle}
                      </Text>
                    ) : null}
                  </View>
                  {right}
                </View>
              ) : null}
            </View>
            {body}
            {footer ? <View style={{ paddingHorizontal: pad, paddingTop: sp(10), paddingBottom: sp(closeLabel ? 0 : 12) }}>{footer}</View> : null}
            {closeLabel ? (
              <View style={{ paddingHorizontal: sp(16), paddingVertical: sp(10), alignItems: large ? "center" : "stretch" }}>
                <Button label={closeLabel} variant="secondary" onPress={() => close()} fullWidth={!large} />
              </View>
            ) : null}
          </Animated.View>
        </View>
      </Dismiss.Provider>
    </Overlay>
  );
}
