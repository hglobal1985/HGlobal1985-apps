/**
 * 每一頁的底：上方工具列＋可以捲的內容＋（要的話）固定在下面的按鈕。左右留白、平板和電腦的最大寬度都算好了。
 *   <Screen title="我的最愛" up="/me" right={<TopBarButton … />} onRefresh={reload}>…</Screen>
 * 分頁的第一頁（首頁、找課、聊天、我的）給 root。
 */
import { useState, type ReactNode, type RefObject } from "react";
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { refreshAll } from "../data/query.ts";
import { useLayout } from "../theme/layout.ts";
import { useTheme } from "../theme/theme.tsx";
import { through } from "../theme/through.ts";
import { shadow } from "../theme/tokens.ts";
import { useVisible } from "../theme/visible";
import { AppMark } from "./app-mark";
import { BackToTop, wayOf } from "./back-to-top";
import { usePageTitle } from "./page-title";
import { ScrollBox, useScrollBox } from "./scroll-box.ts";
import { PullRefresh } from "./pull-refresh";
import { TopBar, type TopBarProps } from "./top-bar.tsx";
import { Trim } from "./trim.tsx";

export type ScreenProps = {
  title: string;
  subtitle?: string;
  /** 瀏覽器分頁上的名字和畫面上的標題不一樣時才給（首頁畫面上寫「早安，某某」）。 */
  pageTitle?: string;
  /** 前面沒有頁面可以退時，返回鈕去哪裡（上一層的網址）。 */
  up?: string;
  /** 五個分頁的第一頁：沒有返回鈕，左邊是標誌。 */
  root?: boolean;
  leading?: TopBarProps["leading"];
  right?: ReactNode;
  /** 自己畫工具列；false＝不要工具列。 */
  bar?: ReactNode | false;
  /** 固定在工具列下面、不跟著捲（搜尋框、分頁鈕）。 */
  top?: ReactNode;
  /** 放在最前面、左右滿版、跟著捲（封面、播放器）。 */
  hero?: ReactNode;
  /** 固定在最下面（主要按鈕、輸入框）；鍵盤打開時貼著鍵盤。 */
  footer?: ReactNode;
  /** 右下角的 ＋ 之類。 */
  fab?: ReactNode;
  /** 浮在內容上面的一條（勾了很多個時的深色長條）：沒有白底；內容最下面會多留位置，不會被蓋住。 */
  float?: ReactNode;
  /** 過節時最上面加一塊佈景的背景（成就、排行榜、邀請頁）；平常沒有。不佔位置。 */
  crown?: boolean;
  /** 內容多寬：read 適合閱讀（預設）；wide 卡片牆；full 滿版。 */
  width?: "read" | "wide" | "full";
  /** 內容之間的間隔；預設 14。 */
  gap?: number;
  /** 左右不留白（自己排）。 */
  bare?: boolean;
  /** 往下拉重新整理。 */
  /** 往下拉重新整理。不寫＝這一頁正在看的資料全部重抓；填到一半怕被打斷的頁給 false。 */
  onRefresh?: (() => Promise<unknown>) | false;
  /** 內容自己會捲就給 false。 */
  scroll?: boolean;
  onScroll?: (y: number) => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** 電腦寬螢幕放在右邊那一欄的東西；其他裝置接在內容最下面。 */
  aside?: ReactNode;
  children?: ReactNode;
};
export function Screen({ title, subtitle, pageTitle = title, up, root, leading, right, bar, top, hero, footer, fab, float, crown, width = "read", gap = 14, bare, onRefresh = refreshAll, scroll = true, onScroll, scrollRef, aside, children }: ScreenProps) {
  const { c, look, sz, sp } = useTheme();
  const l = useLayout();
  const safe = useSafeAreaInsets();
  const { bottom, typing } = useVisible();
  const box = useScrollBox(scrollRef);
  usePageTitle(pageTitle);
  const [way, setWay] = useState<ReturnType<typeof wayOf>>(null);
  const max = width === "full" ? undefined : width === "wide" ? l.wideMax : l.readMax;
  const side = bare ? 0 : l.gutter;
  /** 固定在上面、下面的那一條，裡面的東西和內容對齊。 */
  const inner = { width: "100%", maxWidth: max, alignSelf: "center", gap: sp(8) } as const;
  const asideRight = !!aside && l.aside;
  const body = (
    <View style={{ width: "100%", maxWidth: max ? max + side * 2 : undefined, alignSelf: "center", paddingHorizontal: side, paddingTop: bare ? 0 : sp(14), paddingBottom: sp(28) + (footer ? 0 : bottom || safe.bottom) + (float ? sz(76) : 0), gap: sp(gap), flexGrow: scroll ? undefined : 1, minHeight: 0 }}>
      {children}
      {asideRight ? null : aside}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.background, minHeight: 0 }}>
      {bar === false ? null : (bar ?? <TopBar title={title} subtitle={subtitle} up={root ? false : up} leading={leading ?? (root && !l.side ? <AppMark /> : undefined)} right={right} />)}
      {top ? (
        <View style={{ backgroundColor: c.bar, paddingHorizontal: l.gutter, paddingVertical: sp(8), boxShadow: shadow.bar, zIndex: 1 }}>
          <View style={inner}>{top}</View>
        </View>
      ) : null}
      <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {scroll ? (
            <ScrollBox.Provider value={box}>
              <ScrollView
                ref={box.ref}
                {...({ dataSet: { scroll: "main" } } as object)}
                style={{ flex: 1 }}
                contentContainerStyle={{ flexGrow: 1 }}
                keyboardShouldPersistTaps="handled"
                scrollEventThrottle={32}
                onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
                  const { y } = e.nativeEvent.contentOffset;
                  const left = e.nativeEvent.contentSize.height - e.nativeEvent.layoutMeasurement.height - y;
                  box.tell(y, left);
                  setWay(wayOf(y, left));
                  onScroll?.(y);
                }}
              >
                {crown && look.trim ? (
                  <Trim>
                    <look.trim.crown />
                  </Trim>
                ) : null}
                {onRefresh ? <PullRefresh onRefresh={onRefresh} box={box.ref} /> : null}
                {hero}
                {body}
              </ScrollView>
              <BackToTop way={way} box={box.ref} lift={!!fab || !!float} />
            </ScrollBox.Provider>
          ) : (
            <>
              {hero}
              {body}
            </>
          )}
          {fab ? <View style={[{ position: "absolute", right: sp(16), bottom: sp(16) }, through]}>{fab}</View> : null}
          {float ? (
            <View style={[{ position: "absolute", left: l.gutter, right: l.gutter, bottom: sp(14) + (footer ? 0 : safe.bottom) }, through]}>
              <View style={[inner, through]}>{float}</View>
            </View>
          ) : null}
        </View>
        {asideRight ? (
          <ScrollView style={{ flexGrow: 0, flexBasis: 320 }} contentContainerStyle={{ gap: sp(gap), paddingTop: sp(14), paddingBottom: sp(28), paddingRight: l.gutter }}>
            {aside}
          </ScrollView>
        ) : null}
      </View>
      {footer ? (
        <View style={{ backgroundColor: c.bar, boxShadow: shadow.nav, paddingHorizontal: l.gutter, paddingTop: sp(10), paddingBottom: sp(10) + (bottom || typing ? 0 : safe.bottom), marginBottom: bottom }}>
          <View style={inner}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}
