import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { usePermPoint } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";
import { AppText } from "./text";

/**
 * 收合標題列的統一長相（杜杜龍 2026-12-09 永久指示：設定頁所有可收合的標題列，一律做成「統計分析」頁的樣子，不可另做）：
 * 白色圓角卡片一列＝粗體標題（＋下面一行小字說明 `subtitle`，可省略）＋右邊箭頭；`icon` 是左邊的圓底小圖示（可省略）。
 * 展開時（`open`）變成淡綠底＋綠色粗框，底下的內容請放進 `FoldNest`（左邊綠線＋縮排）。
 * 一般不用直接用它：用 `Fold`（區塊）或 `Section fold`（整頁的大區塊）就會自動是這個樣子；只有「展開狀態要自己管」（例如展開才去讀資料）才直接用。
 */
export function FoldHead({ title, subtitle, right, icon, open, onPress, perm: permOn }: { title: string; subtitle?: string; right?: ReactNode; icon?: IconName; open: boolean; onPress: () => void; /** false＝外層（Fold／Section）已經算過權限，這裡不重複。 */ perm?: false }) {
  const { c } = useTheme();
  // 功能權限模組（lib/perm-point.tsx）：設定功能頁裡的標題列可以分配誰看得到。
  const perm = usePermPoint("sec", permOn === false ? false : title);
  if (perm.hidden) return null;
  const head = (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}，${open ? "點一下收起" : "點一下展開"}`}
      onPress={onPress}
      style={[styles.card, styles.head, styles.headPad, { backgroundColor: c.surface, borderColor: c.border }, open && foldHeadOpen(c), open && styles.headPadOpen]}
    >
      {icon ? (
        <View style={[styles.icon, { backgroundColor: open ? c.surface : c.accentSoft }]}>
          <Icon name={icon} size={20} color={c.accentText} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline" accessibilityRole="header" style={{ fontWeight: "800" }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
    </Pressable>
  );
  return perm.marker ? (
    <View style={{ gap: space.sm }}>
      {perm.marker}
      {head}
    </View>
  ) : (
    head
  );
}

/**
 * 可收合區塊（杜杜龍 2026-11-26 永久指示：設定頁裡所有控制頁面的子標題列／區塊，預設全部收起，點標題列才展開細項）。
 * 設定下的各管理頁一律用它包住「有標題的區塊」：標題列整條可點（右側箭頭），預設收起；`defaultOpen` 只給特殊情況（不要隨便用）。
 * `right` 放標題列右側的小資訊（張數、狀態…，不可點）。
 * 兩種排法，收起時長得一模一樣（白色卡片一列，杜杜龍 2026-12-09 統一）：
 * - `card`（預設）＝標題列與內容包在同一張卡片裡（內容是文字、欄位這類簡單的東西）；
 * - `card={false}`＝標題列自己一張卡片，展開後內容放在下面的 `FoldNest`（內容本身就是好幾張卡片或又有收合列時用，避免卡片包卡片）。
 */
export function Fold({ title, subtitle, right, children, defaultOpen = false, card = true }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode; defaultOpen?: boolean; card?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const perm = usePermPoint("sec", title);
  if (perm.hidden) return null;
  if (!card) {
    return (
      <View style={{ gap: space.sm }}>
        {perm.marker}
        <FoldHead perm={false} title={title} subtitle={subtitle} right={right} open={open} onPress={() => setOpen((v) => !v)} />
        {open ? <FoldNest gap={space.md}>{children}</FoldNest> : null}
      </View>
    );
  }
  const box = (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, paddingHorizontal: space.md }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${title}，${open ? "點一下收起" : "點一下展開"}`} onPress={() => setOpen((v) => !v)} style={[styles.head, { paddingVertical: space.sm - 1 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="headline" style={{ fontWeight: "800" }}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" tone="muted">
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {right}
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
  // 權限編輯模式：鑰匙標記一律放在卡片外面的正上方（和 Section、FoldHead 同一個位置）。
  return perm.marker ? (
    <View style={{ gap: space.sm }}>
      {perm.marker}
      {box}
    </View>
  ) : (
    box
  );
}

/**
 * 展開後「下一層」的內容外框（杜杜龍 2026-12-09：統計分析「進階統計」展開後底下一層和上一層長得一模一樣，會錯亂）：
 * 左邊一條綠色直線＋往右縮排，一眼看出「這些是上面那一列裡面的東西」；巢狀幾層就縮幾層。
 * 可展開的標題列打開時，請搭配 `foldHeadOpen(c)` 讓標題列變淡綠底、綠框，和底下的直線同一個顏色（`FoldHead` 已內建）。
 */
export function FoldNest({ children, gap = space.sm }: { children: ReactNode; gap?: number }) {
  const { c } = useTheme();
  return <View style={[styles.nest, { borderLeftColor: c.accent, gap }]}>{children}</View>;
}
/** 已展開的標題列樣式：淡綠底＋綠框（和 `FoldNest` 的直線同色）。 */
export function foldHeadOpen(c: { accent: string; accentSoft: string }) {
  return { backgroundColor: c.accentSoft, borderColor: c.accent, borderWidth: 2 };
}

const styles = StyleSheet.create({
  nest: { borderLeftWidth: 3, marginLeft: space.sm, paddingLeft: space.sm },
  card: { borderRadius: radius.lg, borderWidth: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 56 },
  // 標題列自己一張卡片時的內距；展開後框線變粗 1px，內距少 1px，文字才不會跳動。
  headPad: { paddingHorizontal: space.md, paddingVertical: space.sm },
  headPadOpen: { paddingHorizontal: space.md - 1, paddingVertical: space.sm - 1 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  body: { gap: space.md, paddingBottom: space.md },
});
