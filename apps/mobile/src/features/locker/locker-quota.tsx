import { useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { LOCKER_NAME, type Rank } from "@/api/client";
import { useApi } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Icon } from "@/ui";
import { dimStyle } from "@/ui/dim-backdrop";
import { useBackToClose } from "@/lib/back-close";
import { pageZoom } from "@/lib/page-zoom";
import { sizeLabel } from "./size-input";

/**
 * Line儲存櫃的「資格與容量」顯示（杜杜龍 2026-12-16）：
 * - `LockerForever`：「檔案永久保存，永遠不會過期」的一行醒目橫幅（深綠底白字，點 i 浮出完整說明），放在儲存櫃設定面板最上面、
 *   還沒開通前的介紹頁（不論符不符合資格）。鼓勵大家使用的文字只寫在這裡。
 * - `LockerQualify`：不符合資格的人看到的「使用資格」：從哪個獎銜開始可以用、各獎銜區間的容量。
 * - `lockerQuotaRanges`：把「最低獎銜＋依獎銜分級」換成「3%～未滿15%：1GB」這種白話區間（後台設定頁的預覽也用它）。
 */

export type LockerQuotaRange = { label: string; gb: number };
export const lockerGbText = (gb: number) => (gb > 0 ? sizeLabel(gb) : "不限容量");

/** 實際門檻：最低獎銜和最低一級容量取較高的（沒有對應任何一級＝不開放，杜杜龍 2026-12-16；和後端 lockerGateRank 同一套）。 */
export function lockerGateRank(minRank: string, tiers: { rank: string }[], ranks: { code: string }[]): string {
  const idx = (code: string) => ranks.findIndex((r) => r.code === code);
  const lowest = tiers.filter((t) => idx(t.rank) >= 0).sort((a, b) => idx(a.rank) - idx(b.rank))[0]?.rank;
  return lowest && idx(lowest) > idx(minRank) ? lowest : minRank;
}

/** 算出各獎銜區間的容量（和後端 quotaFor 同一套：取會員獎銜達到的最高一級；沒有對應任何一級＝不開放，不列出）。 */
export function lockerQuotaRanges(minRank: string, tiers: { rank: string; gb: number }[], ranks: Rank[]): LockerQuotaRange[] {
  if (!ranks.length || !tiers.length) return [];
  const idx = (code: string) => ranks.findIndex((r) => r.code === code);
  const name = (code: string) => ranks.find((r) => r.code === code)?.name ?? code;
  const min = Math.max(0, idx(lockerGateRank(minRank, tiers, ranks)));
  // 同一個獎銜設了兩級：取後面那一級（和後端一樣，以排序後最高的為準）。
  const sorted = [...new Map(tiers.filter((t) => idx(t.rank) >= 0).map((t) => [t.rank, t])).values()].sort((a, b) => idx(a.rank) - idx(b.rank));
  const below = sorted.filter((t) => idx(t.rank) <= min);
  if (!below.length) return [];
  const starts = [{ rank: ranks[min]!.code, gb: below[below.length - 1]!.gb }, ...sorted.filter((t) => idx(t.rank) > min)];
  return starts.map((s, i) => {
    const next = starts[i + 1];
    return { label: next ? `${name(s.rank)}～未滿${name(next.rank)}` : `${name(s.rank)}以上`, gb: s.gb };
  });
}

/** 目前設定下的區間（畫面用）。 */
export function useLockerQuota() {
  const { config } = useUiConfig();
  const ranks = useApi<Rank[]>("/ranks");
  const list = ranks.data ?? [];
  const gate = lockerGateRank(config.app.lockerMinRank, config.app.lockerTiers, list);
  const minRankName = list.find((r) => r.code === gate)?.name ?? "";
  return { minRankName, ranges: lockerQuotaRanges(config.app.lockerMinRank, config.app.lockerTiers, list) };
}

/** 「永遠不會過期」的完整說明（點橫幅右邊的 i 才浮出來）。 */
export const LOCKER_FOREVER_TITLE = "檔案永久保存，永遠不會過期";
export const LOCKER_FOREVER_TEXT = `LINE 聊天室的照片、影片、檔案過一段時間就會過期打不開；傳進${LOCKER_NAME}的永遠都在，隨時找得到、分享得出去。重要的資料，現在就傳進來吧！`;

/**
 * 「永遠不會過期」醒目橫幅（杜杜龍 2026-12-16 改成一行）：深綠底、左邊白底方塊裡的「無限」線條圖示（不用 emoji，每支手機長得一樣）、
 * 一行標題、右邊白圈「i」。完整說明不佔版面，點 i 才浮在畫面上（背景變暗；按「知道了」、點暗處、返回鍵／上一頁都會關掉）。
 */
export function LockerForever() {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const box = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const show = () => box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => { setTop((y + h) / pageZoom() + 10); setOpen(true); });
  const close = () => setOpen(false);
  useBackToClose(close, open);
  const ic = (
    <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
      <Icon name="infinite" size={26} color={c.accent} />
    </View>
  );
  return (
    <>
      <View ref={box} accessibilityRole="summary" style={{ flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: c.accent, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 10 }}>
        {ic}
        <AppText numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, fontSize: 17, lineHeight: 24, fontWeight: "900", color: "#FFFFFF" }}>
          {LOCKER_FOREVER_TITLE}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="看說明" onPress={show} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="information-circle-outline" size={32} color="#FFFFFF" />
        </Pressable>
      </View>
      <Modal transparent visible={open} animationType="fade" onRequestClose={close}>
        <Pressable accessibilityLabel="關閉說明" onPress={close} style={[StyleSheet.absoluteFill, dimStyle]} />
        <View style={{ position: "absolute", top, left: 0, right: 0, alignItems: "center", paddingHorizontal: space.md }}>
          <View style={{ width: "100%", maxWidth: 520, backgroundColor: c.surface, borderRadius: 16, padding: space.lg, gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Icon name="infinite" size={26} color={c.accent} />
              <AppText style={{ flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "900", color: c.accentText }}>{LOCKER_FOREVER_TITLE}</AppText>
            </View>
            <AppText style={{ fontSize: 16, lineHeight: 26 }}>{LOCKER_FOREVER_TEXT}</AppText>
            <Button label="知道了" onPress={close} fullWidth />
          </View>
        </View>
      </Modal>
    </>
  );
}

/** 不符合資格的人看到的「使用資格」（杜杜龍 2026-12-16：畫面要顯示資格是什麼）。 */
export function LockerQualify() {
  const { c } = useTheme();
  const { minRankName, ranges } = useLockerQuota();
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">誰可以擁有自己的{LOCKER_NAME}</AppText>
      <AppText style={{ fontSize: 17, lineHeight: 26 }}>
        獎銜達到「<AppText style={{ fontSize: 17, fontWeight: "900", color: c.accentText }}>{minRankName || "…"}</AppText>」以上的會員，自動擁有自己的儲存櫃，容量依獎銜：
      </AppText>
      <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
        {ranges.map((r, i) => (
          <View key={r.label} style={{ flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, backgroundColor: i % 2 ? c.surface : c.accentSoft }}>
            <AppText style={{ flex: 1, fontSize: 16 }}>{r.label}</AppText>
            <AppText style={{ fontSize: 16, fontWeight: "800", color: c.accentText }}>{lockerGbText(r.gb)}</AppText>
          </View>
        ))}
      </View>
      <AppText tone="muted" style={{ lineHeight: 22 }}>
        還沒到這個獎銜也可以用：請有儲存櫃的夥伴（例如你的上手）把你加為「共同協作者」，就能一起使用他的儲存櫃。
      </AppText>
    </Card>
  );
}

/**
 * 年資等級的雲端容量獎勵（杜杜龍 2026-12-16）：首次達到第 N 級＋bonus[N-1] GB，逐級累加（不是區間）。
 * `levelBonusGroups`：把連續相同獎勵的等級併成一列（第 1～60 級：每升一級＋2GB），畫面才不會列 60 行。
 */
export type LevelBonusGroup = { from: number; to: number; gb: number };
export function levelBonusGroups(bonus: number[]): LevelBonusGroup[] {
  const out: LevelBonusGroup[] = [];
  bonus.forEach((gb, i) => {
    const last = out[out.length - 1];
    if (last && last.gb === gb && last.to === i) last.to = i + 1;
    else out.push({ from: i + 1, to: i + 1, gb });
  });
  return out;
}
/** 等級 1～level 的獎勵合計（和後端 levelBonusGb 同一套）。 */
export const levelBonusSum = (bonus: number[], level: number) => Math.round(bonus.slice(0, Math.max(0, level)).reduce((n, x) => n + (x || 0), 0) * 1024) / 1024;

/** 一張兩欄小表（左：說明，右：容量），獎銜容量與年資獎勵共用。 */
export function QuotaTable({ rows }: { rows: { label: string; value: string }[] }) {
  const { c } = useTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
      {rows.map((r, i) => (
        <View key={`${r.label}${i}`} style={{ flexDirection: "row", alignItems: "center", minHeight: 40, paddingHorizontal: space.md, gap: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, backgroundColor: i % 2 ? c.surface : c.accentSoft }}>
          <AppText style={{ flex: 1, fontSize: 15 }}>{r.label}</AppText>
          <AppText style={{ fontSize: 15, fontWeight: "800", color: c.accentText }}>{r.value}</AppText>
        </View>
      ))}
    </View>
  );
}

const groupLabel = (g: LevelBonusGroup) => (g.from === g.to ? `首次達到第 ${g.from} 級` : `第 ${g.from}～${g.to} 級（每升一級）`);
/** 年資獎勵表（儲存櫃設定面板用）：併成區段列出，最後一列寫「最高可累計」。 */
export function levelBonusRows(bonus: number[]): { label: string; value: string }[] {
  const rows = levelBonusGroups(bonus).filter((g) => g.gb > 0).map((g) => ({ label: groupLabel(g), value: `＋${sizeLabel(g.gb)}` }));
  return rows.length ? [...rows, { label: `第 ${bonus.length} 級最多累計`, value: `＋${sizeLabel(levelBonusSum(bonus, bonus.length))}` }] : [];
}
