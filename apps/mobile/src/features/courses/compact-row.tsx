import { splitTitles, useRotating } from "@/lib/rotate";
import { useState, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";
import { radius, space, type as typo } from "@/theme/tokens";
import { AppText, NARROW, narrowDate } from "@/ui";
import { AskChipOver, useAskChip } from "@/ui/ask-chip";
import { fadedStyle } from "@/ui/fade-style";

/** 可以長按的列：手機瀏覽器長按不要選到字、不要跳出系統選單。 */
const NO_SELECT = Platform.OS === "web" ? ({ userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as object) : null;

/**
 * 全站「清單列」模組（杜杜龍 2026-11-21：所有「清單」模式一律照中心頁清單的樣子，改一次全站一起變）：
 * - `CompactRow`＝一列：左側縮圖／圖示、第一行標題（單行「…」）、第二行 `meta`（日期膠囊＋文字）、右側按鈕區；列高很窄、上下行距緊密。
 * - `RowButtons`＝右側按鈕區：「加入我的最愛」「分享」靠得很近，分享鈕貼齊最右邊。
 * - `MetaLine`＝第二行（日期膠囊＋說明文字）。
 * - `ListSection`＝區塊標題列（區塊名稱＋教材數量），內容是 0 就淡化。
 * 用在：中心頁「清單」、系列頁「清單」（`CenterListCard`）、教材卡頁「清單」（`MaterialRow`、`FullVersionList`）。要改清單的樣子只改這個檔案。
 */
export function CompactRow({ leading, title, titleLines = 1, meta, actions, onPress, onLongPress, highlight, faded, label, anchor, kicker, corner }: { /** 右下角（按鈕區正下方）的小東西：教材的讚膠囊（杜杜龍 2026-12-23 甲款）。 */ corner?: ReactNode; /** 長按這一列（儲存櫃的多選編輯用，杜杜龍 2026-12-18）；有給的時候手機瀏覽器長按不會選到字。 */ onLongPress?: () => void; /** 標題上方的第一行小字（例如「系列 › 課程」，杜杜龍 2026-12-13 選 G 款）。 */ kicker?: ReactNode; /** 切換瀏覽／編輯時讓畫面停在這一列用的錨點（`scroll-anchor.ts`，格式 `anc-<教材編號>`）。 */ anchor?: string; /** 標題最多幾行（預設 1；教材列用 2，太長自動加高，杜杜龍 2026-11-23）。 */ titleLines?: number; leading?: ReactNode; title: string; meta?: ReactNode; actions?: ReactNode; onPress?: () => void; highlight?: boolean; faded?: boolean; label?: string }) {
  const { c } = useTheme();
  // 有讚膠囊的列：按鈕區高度、膠囊寬度（預設值就是手機的實際大小，量到不同才重畫）。
  const [actH, setActH] = useState(36);
  const [cornerW, setCornerW] = useState(40);
  const cornerTop = actH - 4 + CORNER_GAP;
  return (
    <View nativeID={anchor} style={faded ? fadedStyle : undefined}>
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={label}
        disabled={!onPress}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        style={({ pressed }) => [styles.row, { borderBottomColor: c.border }, highlight && { backgroundColor: c.accentSoft, borderRadius: radius.md }, pressed && { opacity: 0.7 }, onLongPress ? NO_SELECT : null]}
      >
        {leading}
        <View style={[{ flex: 1, minWidth: 0 }, corner ? styles.top : null]}>
          {kicker}
          <View style={corner ? { minHeight: cornerTop + CORNER_H } : null}>
          {/* 加入清單、分享鈕靠右上，和標題同一列；下面的上台者等資料可以一路寬到最右邊（杜杜龍 2026-12-10，以「高雄場」為模板）。 */}
          <View style={styles.titleRow}>
            <AppText variant="headline" numberOfLines={titleLines} style={[styles.tight, { flex: 1, minWidth: 0 }]}>
              {title}
            </AppText>
            {/* 按鈕比一行標題高：上下各收 4，不把標題和下面的上台者撐開。 */}
            {actions ? <View onLayout={corner ? (e) => setActH(Math.round(e.nativeEvent.layout.height)) : undefined} style={[styles.actions, { marginVertical: -4 }]}>{actions}</View> : null}
          </View>
          {/* 讚固定在按鈕區正下方、間隔一樣（杜杜龍 2026-12-23）：不跟著標題幾行、有沒有上台者上下跑。 */}
          {corner ? <View style={{ paddingRight: cornerW + 6 }}>{meta}</View> : meta}
          {corner ? (
            <View style={[styles.corner, { top: cornerTop }]} onLayout={(e) => setCornerW(Math.ceil(e.nativeEvent.layout.width))}>
              {corner}
            </View>
          ) : null}
          </View>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * 第二行：日期膠囊＋文字（沒有日期也沒有文字就不顯示）。
 * 用橫排 View（不是同一段文字裡塞小字膠囊）：混用不同字級的行內文字會讓整行基線上下偏移，造成標題上方的行距比下方大（杜杜龍 2026-11-21 回報）。
 */
export function MetaLine({ date, text, lead, sharers }: { date?: string; text?: string; /** 文字前面的小圖示（例如附件來源的迴紋針）。 */ lead?: ReactNode; /** 分享者：每位一行（姓名粗體＋獎銜·職稱），不截斷。 */ sharers?: { name: string; shown?: string; rank: string; title: string; detail: string; partner?: { name: string; shown?: string } }[] }) {
  const { c } = useTheme();
  if (!date && !text && !sharers?.length) return null;
  return (
    <View style={{ gap: 2 }}>
    {date || text ? <View style={styles.meta}>
      {date ? (
        <View style={[styles.chip, { backgroundColor: c.accentSoft }]}>
          <Text style={[styles.chipText, { color: c.accentText }, NARROW]} numberOfLines={1}>
            {narrowDate(date)}
          </Text>
        </View>
      ) : null}
      {text && lead ? <View style={{ flexShrink: 0, marginRight: -2 }}>{lead}</View> : null}
      {text ? (
        <AppText variant="callout" tone="muted" numberOfLines={1} style={[styles.metaText, { flexShrink: 1 }]}>
          {text}
        </AppText>
      ) : null}
    </View> : null}
    {sharers?.map((x, i) => (
      // 每位一行、前面「·」項目符號、不截斷（杜杜龍 2026-12-10 取代 2026-12-04 的「只有一位強制同一列」）。
      <SharerLine key={i} x={x} />
    ))}
    </View>
  );
}

/** 右側按鈕區：按鈕之間靠得很近，整組貼齊列的最右邊。 */
export function RowButtons({ children }: { children: ReactNode }) {
  // floatAvoid：右下角浮動鈕停下來時會讓開（ui/scroll-top.tsx）
  return (
    <View style={styles.buttons} {...({ dataSet: { floatAvoid: "" } } as object)}>
      {children}
    </View>
  );
}

/** 清單卡的外框樣式：列與列之間不留空（Card 預設有 gap，會讓第一列上方多出一截，杜杜龍 2026-11-21 回報）。 */
export const LIST_CARD = { paddingVertical: 0, paddingHorizontal: space.sm, gap: 0 } as const;

/**
 * 區塊（或課程）標題列（杜杜龍 2026-11-21 選定方案 C「淡綠標題列」）：整條淡綠底、貼齊卡片左右與上緣；左邊是教材數量的白底圓圈（綠字），
 * 接著區塊／課程名稱（綠色粗體、最多 2 行），右邊放 `actions`（加入我的最愛＋分享，和下方每列的鈕一樣、沒有外框）。數量是 0 就淡化。
 */
/**
 * 綠色標題列（分組標題）：有給 `onToggle` 時整條可點＝收起／展開這一組（杜杜龍 2026-12-09 永久，全站），右邊加箭頭；
 * 預設展開或收起由 `useAutoFold`（auto-fold.ts）決定：一頁放得下全部展開、放不下全部收起。右側的加入清單／分享鈕照常可點。
 * 收起時標題列四角都是圓角（整張卡只剩標題列）。
 */
export function ListSection({ title, count, actions, open = true, onToggle }: { title: string; count: number; actions?: ReactNode; open?: boolean; onToggle?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      disabled={!onToggle}
      onPress={onToggle}
      accessibilityRole={onToggle ? "button" : undefined}
      accessibilityState={onToggle ? { expanded: open } : undefined}
      accessibilityLabel={onToggle ? `${title}，${count} 個，${open ? "點一下收起" : "點一下展開"}` : undefined}
      style={({ pressed }) => [styles.section, { backgroundColor: c.accentSoft }, !open && styles.sectionClosed, count === 0 && fadedStyle, pressed && { opacity: 0.8 }]}
    >
      <View style={[styles.num, { backgroundColor: c.surface }]}>
        <Text style={[styles.numText, { color: c.accentText }]} {...({ dataSet: { noScale: "" } } as object)}>
          {count}
        </Text>
      </View>
      <AppText variant="headline" style={{ flex: 1, fontWeight: "800", color: c.accentText }} numberOfLines={2}>
        {title}
      </AppText>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      {onToggle ? <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={c.accentText} /> : null}
    </Pressable>
  );
}

/** 按鈕區與讚膠囊的間隔、膠囊高度（like-pill.tsx 的 pill）。 */
const CORNER_GAP = 2;
const CORNER_H = Math.round(26 * UI_SCALE);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 4, paddingLeft: space.sm, paddingRight: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  actions: { marginRight: -space.xs },
  /** 有讚膠囊的列一律從上緣排起，每一列的按鈕與讚高度才會一致。 */
  top: { alignSelf: "flex-start" },
  corner: { position: "absolute", right: 0, zIndex: 1 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: space.xs },
  buttons: { flexDirection: "row", alignItems: "center", gap: 0 },
  tight: { lineHeight: 20 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, height: 18 },
  metaText: { lineHeight: 18 },
  measure: { position: "absolute", left: 0, top: 0, width: 2000, flexDirection: "row", opacity: 0 },
  chip: { height: 17, paddingHorizontal: 5, borderRadius: 9, justifyContent: "center" },
  chipText: { fontSize: 12, lineHeight: 17, fontWeight: "700" },
  section: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: -space.sm, paddingVertical: 6, paddingLeft: 16, paddingRight: space.sm, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  sectionClosed: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, marginBottom: 0 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  numText: { fontSize: 13, fontWeight: "800" },
});

/**
 * 分享者姓名一行：點姓名（字小，點擊範圍已放大）旁邊才冒出「認識他」小膠囊，再點膠囊才進個人頁（杜杜龍 2026-12-06）；
 * 約 3 秒沒點就自動收起。共用模組 ui/ask-chip.tsx（留言附上的影片名稱也用同一個）。
 */
function SharerLine({ x }: { x: { name: string; shown?: string; rank: string; title: string; partner?: { name: string; shown?: string } } }) {
  const { c, scheme } = useTheme();
  const ask = useAskChip();
  // 夫妻同一行（杜杜龍 2026-12-13 B 款）：點哪一位的名字，「認識他」就去哪一位。
  const [who, setWho] = useState<{ name: string; shown?: string }>(x);
  const tap = (p: { name: string; shown?: string }) => () => {
    if (ask.open && who.name !== p.name) return setWho(p);
    setWho(p);
    ask.toggle();
  };
  // 姓名、獎銜、職稱強制一列（杜杜龍 2026-12-10）：放不下時只縮小「職稱」的字（姓名、獎銜不縮），縮到剛好塞進這一列；最小 9，再不夠才「…」。
  const [rowW, setRowW] = useState(0); // 整列寬度
  const [usedW, setUsedW] = useState(0); // 「·」＋姓名、獎銜已佔的寬度
  const [need, setNeed] = useState(0); // 職稱用原本字級要多寬
  const room = rowW > 0 ? rowW - usedW : 0; // 職稱能用的寬度（職稱欄不撐滿，「認識他」才能緊貼在文字右邊）
  const base = typo.callout.fontSize;
  const size = room > 0 && need > room ? Math.max(9, Math.floor(((base * room) / need) * 10) / 10) : base;
  // 多個職稱自動輪播，1 秒換一個（杜杜龍 2026-12-10，lib/rotate.ts）；字級依「目前這一個」職稱的寬度算。
  // 上台者整列（姓名、獎銜、職稱）用更淡的灰：淺色界面更淺、深色界面更暗（杜杜龍 2026-12-21）。
  const soft = scheme === "dark" ? "#7C8482" : "#97A39C";
  const title = useRotating(splitTitles(x.title));
  const head = x.name ? (
    <Text>
      <Text accessibilityRole="button" suppressHighlighting onPress={tap(x)} style={{ fontWeight: "800", color: soft }}>{x.shown || x.name}</Text>
      {x.partner ? (
        <>
          <Text accessibilityLabel="夫妻" style={{ color: soft, fontWeight: "400" }}>♥</Text>
          <Text accessibilityRole="button" suppressHighlighting onPress={tap(x.partner)} style={{ fontWeight: "800", color: soft }}>{x.partner.shown || x.partner.name}</Text>
        </>
      ) : null}
    </Text>
  ) : null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
      {/* 每位上台者前面一個「·」項目符號（杜杜龍 2026-12-10）。 */}
      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, zIndex: 2 }} onLayout={(e) => setUsedW(e.nativeEvent.layout.width)}>
      <AppText variant="callout" tone="muted" style={[styles.metaText, { color: soft }, { marginRight: 4 }]}>
        ·
      </AppText>
      {head ? (
        <View style={{ position: "relative", zIndex: 2 }}>
          <AppText variant="callout" tone="muted" numberOfLines={1} style={[styles.metaText, { flexShrink: 0 }]}>
            {head}
          </AppText>
          {/* 「認識他」直接蓋在名字右邊的文字上（杜杜龍 2026-12-11：不要把獎銜、職稱往右推），不佔排版位置。 */}
          {ask.open ? (
            <AskChipOver icon="eye-outline" label="認識他" a11y={`認識${who.shown || who.name}`} onPress={() => { ask.close(); router.push(`/people?name=${encodeURIComponent(who.name)}`); }} />
          ) : null}
        </View>
      ) : null}
      <AppText variant="callout" tone="muted" numberOfLines={1} style={[styles.metaText, { flexShrink: 0, color: soft }]}>
        {x.rank ? `${x.name ? "·" : ""}${x.rank}` : ""}
        {title ? "·" : ""}
      </AppText>
      </View>
      {title ? (
        <View style={{ flexShrink: 1, minWidth: 0, justifyContent: "center" }}>
          <AppText variant="callout" tone="muted" numberOfLines={1} style={[styles.metaText, { fontSize: size, color: soft }]}>
            {title}
          </AppText>
          {/* 量職稱原本字級的寬度（看不到、不佔位置）。 */}
          <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppText variant="callout" numberOfLines={1} style={styles.metaText} onLayout={(e) => setNeed(e.nativeEvent.layout.width)}>
              {title}
            </AppText>
          </View>
        </View>
      ) : null}
    </View>
  );
}
