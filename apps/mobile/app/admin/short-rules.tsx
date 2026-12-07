import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, type ListType } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { LIST_TYPE_LABEL } from "@/features/course-edit/list-type";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { isSuperAdmin } from "@/lib/roles";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Fold, Icon, LoadingView, NoticeBox, Screen, Section, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Rule = { maxMinutes: number; defaultMinutes: number; shorts: number; manual: number; series: { series: string; listType: ListType }[]; courses: { id: string; title: string; series: string; listType: ListType }[] };
type Item = { id: string; courseId: string; title: string; courseTitle: string; minutes: number; now: boolean; next: boolean; manual: boolean };
type Preview = { maxMinutes: number; toOn: Item[]; toOff: Item[]; manual: Item[]; counts: { toOn: number; toOff: number; manual: number; shortsNow: number; shortsAfter: number } };

const MIN = 1;
const MAX = 600;

/**
 * 設定 › 教材自動分類規則（杜杜龍 2026-12-07，超級管理員）：
 * ① 短片自動判斷：單一影片來源（YouTube／Mux）、片長未滿門檻（預設 15 分鐘）、不是同一支影片裁切成多段；新匯入的影片自動套用。
 *    管理員在教材編輯面板手動勾／取消「短片」後，自動規則就不改它。
 *    改門檻或要重新掃描全站：先「預覽」→ 列出會改到的教材，手動改過而結果不同的另外列出，選「保留」或「覆蓋」→ 輸入 ok 才執行。
 * ② 課程清單類型：列出目前設為短片類、主題類的系列卡與教材卡（在系列卡設定、教材卡基本資料修改）。
 */
export default function ShortRulesScreen() {
  const { c } = useTheme();
  const { member, invalidate } = useSession();
  const isSuper = isSuperAdmin(member);
  const { data, error, reload } = useApi<Rule>(isSuper ? "/admin/short-rule" : null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [overwrite, setOverwrite] = useState<"keep" | "overwrite">("keep");
  const [busy, setBusy] = useState(false);
  const cur = minutes ?? data?.maxMinutes ?? 15;
  const dirty = !!data && minutes !== null && minutes !== data.maxMinutes;
  const previewRef = useRef<() => Promise<void>>(async () => undefined);
  // 改了門檻還沒套用就要離開：先跳「儲存／放棄／繼續編輯」；選儲存＝打開預覽（重新掃描要看過預覽、輸入 ok 才執行），留在這頁。
  useUnsavedPrompt({ dirty, save: async () => (await previewRef.current(), false), discard: () => (setMinutes(null), setPreview(null)) });
  if (!isSuper) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const setMin = (n: number) => {
    setMinutes(Math.min(MAX, Math.max(MIN, n)));
    setPreview(null);
  };
  const runPreview = async () => {
    setBusy(true);
    try {
      setPreview(await api<Preview>("GET", `/admin/short-rule/preview?minutes=${cur}`));
      setOverwrite("keep");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  previewRef.current = runPreview;
  const apply = async () => {
    if (!preview) return;
    const ow = overwrite === "overwrite" && preview.counts.manual > 0;
    const lines = [
      `門檻：未滿 ${preview.maxMinutes} 分鐘（之後新匯入的影片也照這個門檻）`,
      `變成短片 ${preview.counts.toOn} 則、取消短片 ${preview.counts.toOff} 則`,
      preview.counts.manual ? (ow ? `手動改過的 ${preview.counts.manual} 則：一併覆蓋成自動判斷的結果（手動標記清除）` : `手動改過的 ${preview.counts.manual} 則：保留手動設定，不改`) : "",
    ].filter(Boolean);
    if (!(await confirmDanger("重新掃描全站短片", `${lines.join("\n")}\n\n確定執行？`, "重新掃描"))) return;
    setBusy(true);
    try {
      const r = await api<{ changed: number; manualReset: number }>("POST", "/admin/short-rule/apply", { maxMinutes: preview.maxMinutes, overwriteManual: ow, confirm: "ok" });
      flashText(`已重新掃描：改了 ${r.changed + r.manualReset} 則${r.manualReset ? `（含手動 ${r.manualReset} 則）` : ""}`);
      setPreview(null);
      setMinutes(null);
      reload();
      invalidate();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const itemRow = (x: Item, showManual = false) => (
    <Pressable key={x.id} accessibilityRole="link" accessibilityLabel={`${x.courseTitle} ${x.title}`} onPress={() => router.push({ pathname: "/course/[id]", params: { id: x.courseId } })} style={[styles.item, { borderColor: c.border }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="callout" numberOfLines={2}>
          {x.title}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {`${x.courseTitle}　${x.minutes ? `${x.minutes} 分鐘` : "片長未知"}`}
        </AppText>
        {showManual ? (
          <AppText variant="caption" tone="danger">
            {`手動：${x.now ? "短片" : "不是短片"} → 自動判斷：${x.next ? "短片" : "不是短片"}`}
          </AppText>
        ) : null}
      </View>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
  const more = (shown: number, total: number) => (total > shown ? <AppText variant="caption" tone="muted">{`只列出前 ${shown} 則，共 ${total} 則。`}</AppText> : null);

  return (
    <Screen header={false}>
      <NoticeBox text="這裡集中管理「教材自動分類」的規則：哪些教材自動算「短片」，以及目前設為短片類、主題類的系列卡與教材卡。改規則或重新掃描全站一定先預覽，手動改過的教材會另外問你要保留還是覆蓋，最後輸入 ok 才會執行。" />

      <Section title="短片自動判斷">
        <Card style={{ gap: space.sm }}>
          <AppText variant="headline">什麼教材自動算「短片」</AppText>
          <AppText variant="callout">① 只有一個影片來源（YouTube 或 Mux 影片；音檔不算）</AppText>
          <AppText variant="callout">② 片長未滿下面設定的分鐘數</AppText>
          <AppText variant="callout">③ 不是「同一支影片裁切成好幾段」的其中一段</AppText>
          <AppText variant="caption" tone="muted">新匯入、上傳或換了影片的教材會自動判斷（最慢 10 分鐘）。管理員在教材編輯面板手動勾選或取消「短片」後，自動規則就不會再改它。系列卡或教材卡設為「短片類」的，底下影片一律算短片（不看片長）。</AppText>
          <AppText variant="callout" style={{ fontWeight: "700" }}>
            片長門檻（未滿幾分鐘算短片）
          </AppText>
          <View style={styles.numRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="門檻減少 1 分鐘" disabled={cur <= MIN} onPress={() => setMin(cur - 1)} style={[styles.step, { borderColor: c.border, opacity: cur <= MIN ? 0.35 : 1 }]}>
              <Icon name="remove" size={26} color={c.text} />
            </Pressable>
            <AppText variant="title" style={{ minWidth: 110, textAlign: "center" }}>
              {`${cur} 分鐘`}
            </AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="門檻增加 1 分鐘" disabled={cur >= MAX} onPress={() => setMin(cur + 1)} style={[styles.step, { borderColor: c.border, opacity: cur >= MAX ? 0.35 : 1 }]}>
              <Icon name="add" size={26} color={c.text} />
            </Pressable>
          </View>
          {cur !== data.defaultMinutes ? (
            <Pressable accessibilityRole="button" onPress={() => setMin(data.defaultMinutes)} style={{ minHeight: minTouch, justifyContent: "center" }}>
              <AppText variant="callout" style={{ color: c.accent, fontWeight: "700" }}>{`恢復預設值（${data.defaultMinutes} 分鐘）`}</AppText>
            </Pressable>
          ) : null}
          {dirty ? <AppText variant="caption" tone="danger">{`門檻改成 ${cur} 分鐘還沒套用：請按下方「預覽重新掃描全站」，確認後才會生效。`}</AppText> : null}
          <AppText variant="caption" tone="muted">{`目前全站短片 ${data.shorts} 則，其中手動設定 ${data.manual} 則。`}</AppText>
          <Button icon="eye-outline" label={busy && !preview ? "預覽中…" : "預覽重新掃描全站"} disabled={busy} onPress={() => void runPreview()} fullWidth />
        </Card>

        {preview ? (
          <Card style={{ gap: space.sm }}>
            <AppText variant="headline">{`預覽：門檻 ${preview.maxMinutes} 分鐘`}</AppText>
            <AppText variant="callout">{`會變成短片：${preview.counts.toOn} 則`}</AppText>
            <AppText variant="callout">{`會取消短片：${preview.counts.toOff} 則`}</AppText>
            <AppText variant="callout" tone={preview.counts.manual ? "danger" : undefined}>{`手動改過、結果不同（衝突）：${preview.counts.manual} 則`}</AppText>
            <AppText variant="caption" tone="muted">{`掃描後全站短片約 ${preview.counts.shortsAfter} 則（目前 ${preview.counts.shortsNow} 則；不含手動衝突的變動）。`}</AppText>
            {preview.toOn.length ? (
              <Fold title={`會變成短片（${preview.counts.toOn}）`}>
                {preview.toOn.map((x) => itemRow(x))}
                {more(preview.toOn.length, preview.counts.toOn)}
              </Fold>
            ) : null}
            {preview.toOff.length ? (
              <Fold title={`會取消短片（${preview.counts.toOff}）`}>
                {preview.toOff.map((x) => itemRow(x))}
                {more(preview.toOff.length, preview.counts.toOff)}
              </Fold>
            ) : null}
            {preview.manual.length ? (
              <View style={{ gap: space.sm }}>
                <AppText variant="callout" style={{ fontWeight: "700" }}>
                  手動改過的教材要怎麼處理？
                </AppText>
                <SegmentTabs options={[{ key: "keep" as const, label: "保留手動設定" }, { key: "overwrite" as const, label: "也要覆蓋" }]} value={overwrite} onChange={setOverwrite} />
                <AppText variant="caption" tone="muted">
                  {overwrite === "keep" ? "保留：下面這些教材維持手動設定，不改。" : "覆蓋：下面這些教材改成自動判斷的結果，並清除手動標記（之後自動規則會管它）。"}
                </AppText>
                <Fold title={`手動改過、會衝突的教材（${preview.counts.manual}）`} defaultOpen>
                  {preview.manual.map((x) => itemRow(x, true))}
                  {more(preview.manual.length, preview.counts.manual)}
                </Fold>
              </View>
            ) : null}
            <View style={styles.actions}>
              <View style={{ flex: 1 }}>
                <Button variant="cancel" label="取消" disabled={busy} onPress={() => setPreview(null)} fullWidth />
              </View>
              <View style={{ flex: 1 }}>
                <Button label={busy ? "執行中…" : "確定重新掃描"} disabled={busy} onPress={() => void apply()} fullWidth />
              </View>
            </View>
          </Card>
        ) : null}
      </Section>

      <Section title="課程清單類型">
        <Card style={{ gap: space.sm }}>
          <AppText variant="callout">短片類：底下影片一律算「短片」；主題類：底下教材一律算「主題」；其他都是混合類（每個教材各自判斷）。系列卡的設定優先於教材卡。</AppText>
          <AppText variant="caption" tone="muted">修改方式：系列卡在系列頁的「系列設定」；教材卡在「教材卡設定 › 基本資料」。</AppText>
        </Card>
        <Fold title={`系列卡（${data.series.length}）`} defaultOpen>
          {data.series.length ? (
            data.series.map((x) => (
              <Pressable key={x.series} accessibilityRole="link" accessibilityLabel={`系列 ${x.series}`} onPress={() => router.push({ pathname: "/series/[name]", params: { name: x.series } })} style={[styles.item, { borderColor: c.border }]}>
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={2}>
                  {x.series}
                </AppText>
                <View style={[styles.tag, { backgroundColor: c.surfaceMuted }]}>
                  <AppText variant="caption" style={{ fontWeight: "700" }}>{LIST_TYPE_LABEL[x.listType]}</AppText>
                </View>
                <Icon name="chevron-forward" size={18} color={c.textMuted} />
              </Pressable>
            ))
          ) : (
            <AppText variant="caption" tone="muted">沒有系列卡設為短片類或主題類。</AppText>
          )}
        </Fold>
        <Fold title={`教材卡（${data.courses.length}）`}>
          {data.courses.length ? (
            data.courses.map((x) => (
              <Pressable key={x.id} accessibilityRole="link" accessibilityLabel={`教材卡 ${x.title}`} onPress={() => router.push({ pathname: "/course/[id]", params: { id: x.id } })} style={[styles.item, { borderColor: c.border }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="callout" numberOfLines={2}>
                    {x.title}
                  </AppText>
                  {x.series ? <AppText variant="caption" tone="muted" numberOfLines={1}>{`系列：${x.series}`}</AppText> : null}
                </View>
                <View style={[styles.tag, { backgroundColor: c.surfaceMuted }]}>
                  <AppText variant="caption" style={{ fontWeight: "700" }}>{LIST_TYPE_LABEL[x.listType]}</AppText>
                </View>
                <Icon name="chevron-forward" size={18} color={c.textMuted} />
              </Pressable>
            ))
          ) : (
            <AppText variant="caption" tone="muted">沒有教材卡自己設為短片類或主題類。</AppText>
          )}
        </Fold>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  numRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.md },
  step: { width: 52, height: 52, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  item: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  tag: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  actions: { flexDirection: "row", gap: space.sm },
});
