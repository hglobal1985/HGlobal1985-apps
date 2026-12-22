import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, resolveUrl, type CoverAiPick } from "@/api/client";
import { formatDuration } from "@/features/uploads/hms";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, LoadingLadybug } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SafeImage } from "@/ui/safe-image";
import { useSheetSave } from "@/features/course-edit/edit-sheet";

const secText = (sec: number) => formatDuration(Math.floor(sec));

/**
 * AI 挑封面「5 選 1」（杜杜龍 2026-12-21）：顯示 AI 挑的前 5 張候選畫面，綠框＝目前用的那一張。
 * 杜杜龍 2026-12-21 第二版：點縮圖「不要立即套用」，先在上方顯示大圖預覽；按「儲存」才真的換成那一張。
 * 放在編輯面板（EditSheet）裡＝登記到面板下方共用的「儲存」（關閉在左、儲存在右，有沒存的選擇時關閉／上一頁會先詢問）；
 * 不在面板裡（設定頁清單）＝選了別張才在下方出現「取消｜儲存」一列。
 * 「重挑這支」＝重新抽格、評分（約 1 分鐘）。用在教材編輯面板、Line儲存櫃影片檔頁、設定 › AI 挑封面的最近結果。
 * pick：已經有資料（設定頁清單）就直接顯示，不另外讀；沒給就自己讀 GET /cover-ai/pick。
 */
export function CoverAiPicker({ target, pick: given, off = false, onChanged, compact = false }: { /** 功能已關閉（設定頁清單直接給）。 */ off?: boolean; target: string; pick?: CoverAiPick; onChanged?: () => void; compact?: boolean }) {
  const { c } = useTheme();
  const [pick, setPick] = useState<CoverAiPick | null>(given ?? null);
  const [loading, setLoading] = useState(!given);
  const [busy, setBusy] = useState<number | "repick" | null>(null);
  /** 點了、正在預覽、還沒儲存的那一張（null＝沒有改選）。 */
  const [sel, setSel] = useState<number | null>(null);
  const load = async () => {
    try {
      setPick(await api<CoverAiPick>("GET", `/cover-ai/pick?target=${encodeURIComponent(target)}`));
    } catch {
      setPick(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (given) setPick(given);
    else void load();
  }, [target, given]); // eslint-disable-line react-hooks/exhaustive-deps
  const pending = sel !== null && !!pick && sel !== pick.chosen;
  const save = async () => {
    if (!pick || sel === null || busy !== null || sel === pick.chosen) return;
    const i = sel;
    setBusy(i);
    try {
      await api("PUT", "/cover-ai/pick", { target, index: i });
      setPick({ ...pick, chosen: i, manual: true });
      setSel(null);
      flashText("已換成這一張當封面");
      onChanged?.();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const inSheet = useSheetSave(pick?.cands.length ? { label: "儲存", onPress: save, busy: typeof busy === "number", dirty: pending } : null);
  const repick = async () => {
    setBusy("repick");
    setSel(null);
    try {
      const r = await api<{ ok: boolean; note: string }>("POST", "/cover-ai/repick", { target });
      flashText(r.note || (r.ok ? "挑好了" : "沒有挑成功"));
      await load();
      onChanged?.();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (loading) return <LoadingLadybug />;
  const cands = pick?.cands ?? [];
  const closed = off || !!pick?.off;
  const chosenAt = pick?.chosen ?? 0;
  const shownAt = sel ?? chosenAt;
  const shown = cands[shownAt];
  return (
    <View style={{ gap: space.sm }}>
      {!compact ? (
        <AppText variant="caption" tone="muted">
          {cands.length
            ? `AI 從影片抽格評分，綠框＝目前用的封面${pick?.manual ? "（你選的）" : "（AI 第 1 名）"}。點縮圖先看大圖，按「儲存」才會換。`
            : pick?.status === "working"
              ? "AI 正在挑選中…"
              : pick?.status === "fail"
                ? `上次沒挑成功：${pick.note || "抓不到畫面"}。可以按「重挑這支」再試。`
                : closed
                  ? "還沒挑過。"
                  : "還沒挑過（排程會自動挑；也可以按「重挑這支」馬上挑，約 1 分鐘）。"}
        </AppText>
      ) : null}
      {shown?.url ? (
        <View style={[styles.big, { borderColor: pending ? c.text : c.accent }]}>
          <SafeImage source={{ uri: resolveUrl(shown.url) }} style={styles.img} resizeMode="contain" />
          <View style={[styles.badge, { backgroundColor: pending ? "rgba(0,0,0,0.7)" : c.accent }]}>
            <AppText variant="caption" style={{ color: "#fff", fontWeight: "800" }}>{pending ? `預覽第 ${shownAt + 1} 名（還沒儲存）` : `目前的封面・第 ${shownAt + 1} 名`}</AppText>
          </View>
          <View style={[styles.time, { backgroundColor: "rgba(0,0,0,0.6)" }]}>
            <AppText variant="caption" style={{ color: "#fff" }}>{`${secText(shown.sec)}・${Math.round(shown.score)}分`}</AppText>
          </View>
        </View>
      ) : null}
      {cands.length ? (
        <View style={styles.grid}>
          {cands.map((cd, i) => {
            const on = i === chosenAt;
            const looking = pending && i === sel;
            return (
              <Pressable key={cd.key} onPress={() => busy === null && setSel(i === chosenAt ? null : i)} accessibilityRole="button" accessibilityLabel={`第 ${i + 1} 名，${cd.score} 分，${secText(cd.sec)}`} style={[styles.cell, { borderColor: looking ? c.text : on ? c.accent : c.border, borderWidth: on || looking ? 3 : 1, opacity: pending && !looking && !on ? 0.75 : 1 }]}>
                {cd.url ? <SafeImage source={{ uri: resolveUrl(cd.url) }} style={styles.img} resizeMode="cover" /> : null}
                <View style={[styles.badge, { backgroundColor: on ? c.accent : "rgba(0,0,0,0.6)" }]}>
                  <AppText variant="caption" style={{ color: "#fff", fontWeight: "800" }}>{`${i + 1}・${Math.round(cd.score)}分`}</AppText>
                </View>
                <View style={[styles.time, { backgroundColor: "rgba(0,0,0,0.6)" }]}>
                  <AppText variant="caption" style={{ color: "#fff" }}>{secText(cd.sec)}</AppText>
                </View>
                {busy === i ? (
                  <View style={styles.busy}>
                    <LoadingLadybug />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {/* AI 理由只顯示中文的（模型偶爾回英文，杜杜龍 2026-12-21 截圖）。 */}
      {shown?.reason && /[\u4e00-\u9fff]/.test(shown.reason) ? <AppText variant="caption" tone="muted">{`AI 理由：${shown.reason}`}</AppText> : null}
      {!inSheet && pending ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Button variant="cancel" label="取消" fullWidth disabled={busy !== null} onPress={() => setSel(null)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="儲存" icon="save-outline" fullWidth loading={typeof busy === "number"} disabled={busy !== null} onPress={() => void save()} />
          </View>
        </View>
      ) : null}
      <Button label={busy === "repick" ? "AI 挑選中（約 1 分鐘）…" : "重挑這支"} variant="secondary" icon="sparkles-outline" loading={busy === "repick"} disabled={busy !== null || closed} onPress={() => void repick()} />
      {closed && !compact ? <AppText variant="caption" tone="muted">AI 挑封面目前已關閉，不能重挑；已挑好的畫面仍可改選。</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  big: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.sm, overflow: "hidden", backgroundColor: "#000", borderWidth: 3 },
  row: { flexDirection: "row", gap: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  cell: { width: "31.5%", aspectRatio: 16 / 9, borderRadius: radius.sm, overflow: "hidden", backgroundColor: "#000" },
  img: { width: "100%", height: "100%" },
  badge: { position: "absolute", left: 3, top: 3, paddingHorizontal: 5, borderRadius: 6 },
  time: { position: "absolute", right: 3, bottom: 3, paddingHorizontal: 4, borderRadius: 6 },
  busy: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.5)" },
});
