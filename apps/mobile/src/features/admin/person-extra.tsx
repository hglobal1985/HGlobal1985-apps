import { shortRank } from "@/features/rank-short";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon, Select, type SelectOption } from "@/ui";
import { SuggestField, SuggestList, useSuggestions } from "./suggest-input";

/** 獎銜選單：與會員中心相同的清單（後端 /admin/central-options 轉接），最前面多一個「不填」。 */
export function useRankOptions(): SelectOption[] {
  const { data } = useApi<{ ranks: { value: string; label: string }[] }>("/admin/central-options");
  return [{ key: "", label: "不填" }, ...(data?.ranks ?? []).map((r) => ({ key: r.value, label: shortRank(r.label) }))];
}

/**
 * 主講人（課程）、分享者（章節）共用的「獎銜＋職稱」兩欄：獎銜是下拉（中央選單），
 * 職稱是自己輸入的文字，輸入一個字就跳出中央詞庫的關連詞（下拉清單，可點選，也可以自己打，不強迫）。
 * 要改這兩欄的呈現，只改這個檔案，課程與章節兩處一起變。readOnly＝顯示成唯讀（例如勾了「同主講人」）。
 */
/** lockedTitle＝只鎖職稱（上台者已綁定會員，杜杜龍 2026-12-10）：灰色顯示會員資料的職稱，點了呼叫 onPress（彈出修改說明）。 */
export function RankTitleRow({ rank, title, onRank, onTitle, rankOptions, readOnly, who, lockedTitle }: { rank: string; title: string; onRank: (v: string) => void; onTitle: (v: string) => void; rankOptions: SelectOption[]; readOnly?: boolean; who: string; lockedTitle?: { text: string; onPress: () => void } }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  const list = useSuggestions(title, "job_title", focus && !readOnly);
  const rankLabel = rankOptions.find((o) => o.key === rank)?.label ?? (rank || "不填");
  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          {readOnly ? (
            <View style={{ gap: 2 }}>
              <AppText variant="caption" tone="muted">
                獎銜
              </AppText>
              <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
                <AppText variant="body" tone="muted" numberOfLines={1}>
                  {rankLabel}
                </AppText>
              </View>
            </View>
          ) : (
            <Select label="獎銜" value={rank} options={rankOptions} onChange={onRank} />
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="caption" tone="muted">
            職稱
          </AppText>
          {lockedTitle ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${who}職稱：${lockedTitle.text || "會員資料沒有職稱"}（已綁定會員，點這裡看怎麼修改）`} onPress={lockedTitle.onPress} style={[styles.box, styles.locked, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
              <Icon name="lock-closed" size={16} color={c.textMuted} />
              <AppText variant="body" tone="muted" numberOfLines={2} style={{ flex: 1 }}>
                {lockedTitle.text || "（會員資料沒有職稱）"}
              </AppText>
            </Pressable>
          ) : readOnly ? (
            <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
              <AppText variant="body" tone="muted" numberOfLines={1}>
                {title || "（空白）"}
              </AppText>
            </View>
          ) : (
            <SuggestField value={title} onChange={onTitle} onFocusChange={setFocus} placeholder="選填，輸入一個字出現關連詞" accessibilityLabel={`${who}職稱`} />
          )}
        </View>
      </View>
      {focus && !readOnly && !lockedTitle ? <SuggestList list={list} q={title} onPick={(x) => (onTitle(x), setFocus(false))} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm, alignItems: "flex-end" },
  locked: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: space.xs },
  box: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, justifyContent: "center" },
});
