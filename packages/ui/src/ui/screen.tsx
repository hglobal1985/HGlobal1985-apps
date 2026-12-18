import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Animated, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NavigationContext } from "expo-router/react-navigation";
import { onAnyTabReset } from "@/lib/home-reset";
import { useModeProfile } from "@/lib/app-mode";
import { useFabVersion, visibleFab } from "@/lib/fab-registry";
import { usePermClosed } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { usePullRefresh } from "./pull-refresh";
import { EmptyState } from "./empty-state";
import { useScrollTop } from "./scroll-top";
import { AppText } from "./text";

const FooterSlot = createContext<((node: ReactNode) => void) | null>(null);
const StageProgress = createContext<Animated.AnimatedInterpolation<number> | null>(null);
/** 會縮小的 stage（stageCollapse）目前收合到哪：0＝全開、1＝縮到最小（會動的數值，可直接拿去算高度）；頁面沒有會縮小的 stage＝null。 */
export const useStageProgress = () => useContext(StageProgress);

/**
 * 頁面下方固定的操作列（貼在底部主選單上方，內容捲動時不會跟著跑）。
 * 在 Screen 裡面的元件呼叫，傳入要固定的按鈕列（傳 null＝不顯示）；離開頁面時自動移除。
 * 狀態在子元件裡的表單（例如繳費表單）用這個；狀態在頁面本身的，直接用 Screen 的 footer 參數。
 */
export function useScreenFooter(node: ReactNode): void {
  const set = useContext(FooterSlot);
  useEffect(() => {
    set?.(node);
  });
  useEffect(() => () => set?.(null), [set]);
}

/**
 * 分頁頁面的外框：處理安全區、背景色、網頁最大寬度與大標題。
 * 推入的詳情頁使用系統導覽列，傳入 `header={false}`。
 */
/** 網頁版下拉重新整理（lib/web-pull-refresh.ts）認得這個標記：在它裡面往下拉不會重新整理。 */
export const NO_PULL = { dataSet: { noPullRefresh: "" } } as object;

export function Screen({
  title,
  subtitle,
  right,
  children,
  header = true,
  tight = false,
  gap = space.lg,
  footer,
  top,
  topBar,
  stage,
  stageCollapse,
  hero,
  heroFooter,
  lead,
  wide = false,
  gutter: gutterOverride,
  noPull,
  scrollerRef,
}: {
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
  header?: boolean;
  /** 上方留白縮小（內容要貼近上方影片時用）。 */
  tight?: boolean;
  /** 各區塊之間的間距（預設 space.lg）。 */
  gap?: number;
  /** 固定在頁面下方（底部主選單上方）的操作列，例如「報名」、「取消報名／送出」。不會跟著內容捲動。 */
  footer?: ReactNode;
  /** 固定在頁面最上方的功能列（篩選、搜尋…）：往下捲動內容時它永遠留在最上面、不會跟著捲走。 */
  top?: ReactNode;
  /** 最上方的返回工具列（TopBar）：滿版、不受頁面左右留白影響，放在 top 功能列之前。 */
  topBar?: ReactNode;
  /** 固定在頁面最上方的滿版區塊（例如 Line儲存櫃檔案頁上半部的預覽區，杜杜龍 2026-12-17）：不跟著內容捲動，下面的內容往上捲時會被它蓋住。 */
  stage?: ReactNode;
  /**
   * 讓 stage 跟著往上捲慢慢縮小（杜杜龍 2026-12-17 檔案分享頁）：一開始高度 full，內容往上捲多少它就縮多少，縮到 min 就停住、固定在最上面。
   * 給了這個，stage 的內容要自己撐滿外框（高度 100%）。
   */
  stageCollapse?: { full: number; min: number };
  /** 頁面最上方的滿版封面（例如中心頁、系列頁的照片）：放在捲動內容最前面、跟著頁面一起上下捲動（杜杜龍 2026-12-06 永久：不再縮小、不再釘住）。 */
  hero?: ReactNode;
  /** 接在 hero 正下方的區塊（例如中心頁、系列頁的黃色公告列），同樣跟著捲動。 */
  heroFooter?: ReactNode;
  /** 同 hero：任意滿版區塊（例如課程頁的影片／EDM 舞台）放在捲動內容最前面、跟著頁面一起捲動。 */
  lead?: ReactNode;
  /** 圖片、卡片類頁面（首頁、寰宇大學、學習中、系列、成就）：大螢幕時內容用寬版（theme/layout.ts 的 wideMax）；其他頁面用適合閱讀的寬度（readMax）。手機兩者一樣。 */
  wide?: boolean;
  /** 指定左右留白（例如課程頁大螢幕右欄比較窄，用小一點的留白）；預設依畫面寬度（theme/layout.ts）。 */
  gutter?: number;
  /** 這一頁不要「往下拉就重新整理」的手勢（聊天頁，杜杜龍 2026-12-18）：網頁版與 App 都關掉。 */
  noPull?: boolean;
  /** 要從外面捲動這一頁時給（聊天首頁返回後捲到剛剛那位，杜杜龍 2026-12-18）：會拿到這一頁的捲動框。 */
  scrollerRef?: { current: ScrollViewInstance | null };
}) {
  const { c } = useTheme();
  const stackHeader = useModeProfile().stackHeaders;
  const insets = useSafeAreaInsets();
  const pullControl = usePullRefresh();
  const refreshControl = noPull ? undefined : pullControl;
  const [slot, setSlot] = useState<ReactNode>(null);
  // 功能權限模組（lib/perm-point）：超級管理員把這一頁對這個人「關閉」時，整頁內容換成一句說明（設定功能頁才會發生；每一頁不用各自寫）。
  const closed = usePermClosed();
  const bar = closed ? null : (footer ?? slot);
  // 大螢幕版面（杜杜龍 2026-11-18）：內容寬度與左右留白依畫面寬度（theme/layout.ts）。
  const lay = useLayout();
  const maxW = { maxWidth: wide ? lay.wideMax : lay.readMax };
  const gutter = { paddingHorizontal: gutterOverride ?? lay.gutter };
  const hasLead = !!(lead || hero);
  // 全站「回到頁首」浮動鈕（杜杜龍 2026-12-10，ui/scroll-top.tsx）：往下捲一段才出現，按了捲回最上面。
  const { scrollRef, onScroll, onContentSizeChange, onLayout: onScrollerLayout, button: scrollTop } = useScrollTop();
  useEffect(() => {
    if (scrollerRef) scrollerRef.current = scrollRef.current;
  });
  // 底部主選單「再按一次同一顆」回到分頁首頁（lib/home-reset，杜杜龍 2026-12-18）：目前看得到的這一頁捲回最上面。
  const nav = useContext(NavigationContext);
  useEffect(() => onAnyTabReset(() => {
    if (nav && !nav.isFocused()) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }), [nav, scrollRef]);
  // 頁尾多留一段空白，讓最後幾列可以捲到右下角浮動鈕（＋、回到頁首）的上方（杜杜龍 2026-12-12 健康檢查：
  // 儲存櫃清單捲到最底時，最後兩個檔案右邊的「⋯」被浮動鈕蓋住、按不到）。＋直徑 60、離底 16；回到頁首疊在它上方（頂端離底 136）。
  const fabVer = useFabVersion();
  const [fabOn, setFabOn] = useState(false);
  useLayoutEffect(() => setFabOn(!!visibleFab()), [fabVer]);
  // 會縮小的 stage：疊在捲動區上面，高度＝full − 捲動距離（最小 min）；捲動內容最前面留 full 的空白，所以畫面上 stage 的下緣永遠貼著內容。
  const collapse = stage && stageCollapse && !closed ? stageCollapse : null;
  const scrollY = useRef(new Animated.Value(0)).current;
  const span = collapse ? Math.max(1, collapse.full - collapse.min) : 1;
  // 收合進度 0（全開）～1（縮到最小），給頁面裡要跟著一起變的東西用（useStageProgress）。
  const progress = useMemo(() => (collapse ? scrollY.interpolate({ inputRange: [0, span], outputRange: [0, 1], extrapolate: "clamp" }) : null), [!!collapse, scrollY, span]); // eslint-disable-line react-hooks/exhaustive-deps
  const floatClear = scrollTop && fabOn ? 120 : scrollTop || fabOn ? 60 : 0;
  return (
    <FooterSlot.Provider value={setSlot}>
    <StageProgress.Provider value={progress}>
    <View style={{ flex: 1 }} {...(noPull ? NO_PULL : null)}>
    {topBar ? <View style={{ zIndex: 6 }}>{topBar}</View> : null}
    {stage && !closed && !collapse ? <View style={{ zIndex: 5 }}>{stage}</View> : null}
    {top && !closed ? (
      <View style={[styles.top, gutter, { backgroundColor: c.background, borderBottomColor: c.border, paddingTop: (header ? insets.top : 0) + space.sm }]}>
        <View style={[styles.topInner, maxW]}>{top}</View>
      </View>
    ) : null}
    <View style={{ flex: 1 }}>
    <Scroller
      scrollRef={scrollRef}
      onScroll={collapse ? (e) => { scrollY.setValue(e.nativeEvent.contentOffset.y); onScroll(e); } : onScroll}
      onContentSizeChange={onContentSizeChange}
      onLayout={onScrollerLayout}
      scrollEventThrottle={collapse ? 16 : 100}
      refreshControl={refreshControl}
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={[
        styles.content,
        gutter,
        { paddingTop: collapse ? 0 : (hasLead ? 0 : top ? space.md : (header ? insets.top : 0) + (tight ? space.xs : space.lg)), paddingBottom: space.xxl + floatClear },
      ]}
      contentInsetAdjustmentBehavior="automatic"
    >
      {collapse ? (
        // 會縮小的 stage（杜杜龍 2026-12-17）：放在捲動內容裡、用「黏住」的方式——跟著頁面自然往上捲（所以在它上面滑也能捲動頁面），
        // 捲到只剩 min 高就黏在最上面；裡面那層貼著下緣、高度＝full − 捲動距離，所以看起來是整塊慢慢縮小。
        <View style={[{ alignSelf: "stretch", marginHorizontal: -(gutterOverride ?? lay.gutter), height: collapse.full, zIndex: 5, marginBottom: tight ? space.xs : space.lg }, Platform.OS === "web" ? ({ position: "sticky", top: -span } as object) : null]}>
          <Animated.View style={{ position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden", height: scrollY.interpolate({ inputRange: [0, span], outputRange: [collapse.full, collapse.min], extrapolate: "clamp" }) }}>{stage}</Animated.View>
        </View>
      ) : null}
      {hasLead ? (
        <View style={{ alignSelf: "stretch", marginHorizontal: -(gutterOverride ?? lay.gutter), marginBottom: space.lg }}>
          {lead}
          {hero}
          {heroFooter}
        </View>
      ) : null}
      <View style={[styles.inner, maxW, { gap }]}>
        {header && (title || subtitle || right) ? (
          <View style={stackHeader ? styles.headerStack : styles.header}>
            <View style={stackHeader ? undefined : { flex: 1 }}>
              {title ? (
                <AppText variant="display" accessibilityRole="header">
                  {title}
                </AppText>
              ) : null}
              {subtitle ? (
                <AppText tone="muted" variant="callout">
                  {subtitle}
                </AppText>
              ) : null}
            </View>
            {stackHeader && right ? <View style={styles.headerRight}>{right}</View> : right}
          </View>
        ) : null}
        {closed ? <EmptyState icon="lock-closed-outline" title="這個功能沒有開放給你使用" body="這一頁的使用權限由超級管理員設定。" /> : children}
      </View>
    </Scroller>
    {scrollTop}
    </View>
    {bar ? (
      <View style={[styles.footer, gutter, { backgroundColor: c.surface, borderTopColor: c.border }]}>
        <View style={[styles.footerInner, maxW]}>{bar}</View>
      </View>
    ) : null}
    </View>
    </StageProgress.Provider>
    </FooterSlot.Provider>
  );
}

/** 頁面主要捲動區。 */
function Scroller({ children, scrollRef, ...props }: React.ComponentProps<typeof ScrollView> & { scrollRef?: RefObject<ScrollViewInstance | null> }) {
  // 網頁：頁面主要捲動區固定預留捲軸位置（lib/stable-scrollbar.ts 只認這個標記，避免外層每一層都多留一條捲軸寬度）。
  const rest = { ...props, ...({ dataSet: { stableGutter: "" } } as object) };
  return (
    <ScrollView ref={scrollRef} {...rest}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, alignItems: "center" },
  inner: { width: "100%", gap: space.lg },
  top: { alignItems: "center", paddingHorizontal: space.lg, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 5, elevation: 3, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  topInner: { width: "100%" },
  footer: { alignItems: "center", paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, borderTopWidth: 1, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: -2 }, elevation: 6 },
  footerInner: { width: "100%", gap: space.sm },
  header: { flexDirection: "row", alignItems: "flex-end", gap: space.md, marginBottom: space.xs },
  headerStack: { gap: space.sm, marginBottom: space.xs },
  headerRight: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
});
