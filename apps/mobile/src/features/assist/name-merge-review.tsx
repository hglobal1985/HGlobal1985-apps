import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, type AliasMergeResult, type NameMergePage, type NameMergeSuggestion } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, LoadingLadybug, NoticeBox } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { flashText } from "@/ui/flash-notice";

/** 合併完成的一句話：合併成哪個名字、改了幾位會員的資料、有沒有改不了的。 */
export function mergeDoneText(r: AliasMergeResult | null | undefined, name: string): string {
  const base = `已合併成「${name}」`;
  if (!r) return base;
  const fixed = r.rewritten ? `，已把 ${r.rewritten} 位會員的資料改成這個寫法` : "，沒有會員資料需要修改";
  if (r.rewriteFailed < 0) return `${base}，但會員資料沒改成功：${r.rewriteFailedNames[0] ?? "請稍後再合併一次"}`;
  const bad = r.rewriteFailed ? `；${r.rewriteFailed} 位改不了（${r.rewriteFailedNames.join("、")}），請到會員資料手動改` : "";
  return base + fixed + bad;
}

export type MergeKind = "upline_platinum" | "upline_diamond" | "after_meeting_group";

/**
 * 可能是同一個人（杜杜龍 2026-12-13 選 C：系統自動找＋杜杜龍逐一審核，比照夫妻配對建議）。
 * 系統從會員中心讀這個種類所有填過的名字，找出「只差一個字、或只差空白／全形半形」的兩個寫法，一次只看一對：
 * 「是同一人，合併」＝在會員中心把人數少的寫法併進人數多的（可先按「改保留另一個」對調）；之後審核人員規則也認得這個寫法。
 * 「不是同一人」＝記下來，之後不再建議；「略過」＝先看下一對。最下面「看已排除的」可以恢復。
 * 合併時會員資料欄位也直接改成保留的寫法（杜杜龍 2026-12-15：資料庫要乾淨）。
 */
export function NameMergeReview({ type, label, onMerged }: { type: MergeKind; label: string; onMerged?: () => void }) {
  const { c } = useTheme();
  const [page, setPage] = useState<NameMergePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [swapped, setSwapped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showRejected, setShowRejected] = useState(false);
  const load = async () => {
    try {
      setPage(await api<NameMergePage>("GET", `/assist/name-suggestions?type=${type}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    setPage(null);
    setSkipped([]);
    setSwapped(false);
    void load();
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <NoticeBox tone="danger" text={`「可能是同一個人」讀不到：${error}`} />;
  if (!page) return <LoadingLadybug />;
  const left = page.items.filter((x) => !skipped.includes(x.key));
  const cur = left[0] ?? null;
  const keep = cur ? (swapped ? cur.drop : cur.keep) : null;
  const drop = cur ? (swapped ? cur.keep : cur.drop) : null;
  const act = async (fn: () => Promise<unknown>, done: string | ((r: unknown) => string)) => {
    setBusy(true);
    try {
      const r = await fn();
      flashText(typeof done === "string" ? done : done(r));
      setSwapped(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const merge = () =>
    act(async () => {
      const r = await api<AliasMergeResult>("PUT", "/assist/groups/alias", { type, action: "merge", from: [drop!.name, ...drop!.aliases], to: keep!.name });
      onMerged?.();
      return r;
    }, (r) => mergeDoneText(r as AliasMergeResult, keep!.name));
  const reject = (x: NameMergeSuggestion) => act(() => api("POST", "/assist/name-suggestions/reject", { type, a: x.keep.name, b: x.drop.name }), "已記下不是同一人");
  const restore = (key: string) => act(() => api("DELETE", `/assist/name-suggestions/reject?key=${encodeURIComponent(key)}`), "已恢復");
  return (
    <View style={[styles.box, { borderColor: c.accent, backgroundColor: c.surface }]}>
      <AppText variant="headline">{`可能是同一個人（${left.length}）`}</AppText>
      <AppText variant="caption" tone="muted">{`系統自動找「${label}」只差一個字、空白或全形半形的寫法，請一對一對確認。`}</AppText>
      {cur && keep && drop ? (
        <>
          <View style={[styles.pair, { borderColor: c.border }]}>
            <View style={styles.side}>
              <AppText variant="caption" tone="muted">併進來</AppText>
              <AppText variant="title" style={{ color: c.danger }}>{drop.name}</AppText>
              <AppText variant="caption" tone="muted">{`${drop.count} 位學員這樣寫`}</AppText>
            </View>
            <AppText variant="title" tone="muted">→</AppText>
            <View style={styles.side}>
              <AppText variant="caption" tone="muted">保留</AppText>
              <AppText variant="title" style={{ color: c.accentText }}>{keep.name}</AppText>
              <AppText variant="caption" tone="muted">{`${keep.count} 位學員這樣寫`}</AppText>
            </View>
          </View>
          <Button variant="secondary" icon="swap-horizontal-outline" label={`改保留「${drop.name}」`} disabled={busy} onPress={() => setSwapped((v) => !v)} />
          <Button label="是同一人，合併" icon="git-merge-outline" disabled={busy} onPress={() => void merge()} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button variant="cancel" label="不是同一人" disabled={busy} onPress={() => void reject(cur)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label={left.length > 1 ? "略過，看下一對" : "略過"} disabled={busy} onPress={() => (setSkipped((s) => [...s, cur.key]), setSwapped(false))} />
            </View>
          </View>
        </>
      ) : (
        <AppText variant="callout" tone="muted">{skipped.length ? `其他 ${skipped.length} 對已略過，重新打開這一頁會再出現。` : "目前沒有新的建議。"}</AppText>
      )}
      <Button variant="secondary" icon="eye-off-outline" label={`看已排除的（${page.rejected.length}）`} disabled={!page.rejected.length} onPress={() => setShowRejected(true)} />
      {showRejected ? (
        <BottomSheet onClose={() => setShowRejected(false)}>
          <AppText variant="headline">已排除（不是同一人）</AppText>
          <AppText variant="caption" tone="muted">按「恢復」會重新列入建議。</AppText>
          <SheetScroll>
            {page.rejected.map((r) => (
              <SheetRow key={r.key} title={`${r.a} ／ ${r.b}`} subtitle={`排除於 ${r.at.slice(0, 10)}`} chevron={false} disabled={busy} right={<AppText variant="callout" style={{ color: c.accentText, fontWeight: "700" }}>恢復</AppText>} onPress={() => void restore(r.key)} accessibilityLabel={`恢復 ${r.a} 和 ${r.b} 的建議`} />
            ))}
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  pair: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, padding: space.sm },
  side: { flex: 1, minWidth: 0, alignItems: "center", gap: 2 },
  row: { flexDirection: "row", gap: space.sm },
});
