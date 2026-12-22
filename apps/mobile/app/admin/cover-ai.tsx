import { useEffect, useState } from "react";
import { Switch, TextInput, View } from "react-native";
import { api, COVER_AI_MODELS, COVER_AI_WEIGHT_LABELS, DEFAULT_COVER_AI, type CoverAiSettings, type CoverAiStatus, type CoverAiWeights } from "@/api/client";
import { CoverAiPicker } from "@/features/cover-ai/cover-ai-picker";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, ErrorView, Field, Fold, LoadingView, NoticeBox, Screen, Select, SettingsFooter } from "@/ui";
import { confirmAsk, confirmDanger } from "@/features/confirm";
import { flashText } from "@/ui/flash-notice";

/** 一列「說明在左、數字在右」的整數欄（和逐字稿批次設定同一個樣子）。 */
function NumRow({ title, hint, unit, value, max, onChange }: { title: string; hint: string; unit: string; value: number; max: number; onChange: (n: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <AppText style={{ flex: 1, fontWeight: "700" }}>{title}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.sm, backgroundColor: c.surface, minHeight: minTouch }}>
          <TextInput {...NO_AUTOFILL} value={String(value)} onChangeText={(t) => onChange(Math.min(max, Number(t.replace(/\D/g, "").slice(0, 4)) || 0))} keyboardType="number-pad" inputMode="numeric" accessibilityLabel={title} style={[type.body, { width: 56, color: c.text, textAlign: "right", minHeight: minTouch }]} />
          <AppText tone="muted">{unit}</AppText>
        </View>
      </View>
      <AppText variant="caption" tone="muted">{hint}</AppText>
    </View>
  );
}

const when = (iso: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * 設定 › AI 挑封面（超級管理員，杜杜龍 2026-12-21「要有一個後台專屬頁面可以讓我改設定參數」）：
 * 進度（教材、Line儲存櫃影片檔各挑好幾支）、所有參數（抽幾格、跳過頭尾、送 AI 幾格、找人、模型、各項比重、每輪幾支、每天上限、每輪幾分鐘、額外交代）、
 * 最上面的總開關（按了直接生效，關閉＝排程、立即跑、重挑全停，已挑好的封面不變；杜杜龍 2026-12-22）、立即跑一批、全部重挑（兩層確認）、最近 30 筆結果（每筆可以直接 5 選 1）。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function CoverAiScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/cover-ai");
  const q = useApi<CoverAiStatus>(can ? "/admin/cover-ai" : null);
  const saved = q.data?.settings ?? DEFAULT_COVER_AI;
  const [st, setSt] = useState<CoverAiSettings>(saved);
  // 總開關 enabled 按了直接生效，不走「儲存」：比對與帶入都排除它，切換時才不會洗掉其他還沒儲存的修改。
  const rest = (s: CoverAiSettings) => JSON.stringify({ ...s, enabled: true });
  useEffect(() => setSt(saved), [rest(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<CoverAiSettings>) => setSt((x) => ({ ...x, ...p }));
  const setW = (k: keyof CoverAiWeights, v: number) => setSt((x) => ({ ...x, weights: { ...x.weights, [k]: Math.min(50, v) } }));
  const dirty = rest(st) !== rest(saved);
  const [on, setOn] = useState(saved.enabled);
  const [switching, setSwitching] = useState(false);
  useEffect(() => setOn(saved.enabled), [saved.enabled]);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    try {
      await api("PUT", "/admin/cover-ai", { ...st, enabled: on });
      q.reload();
      flashText("已儲存，下一輪就照新設定");
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };
  /** 總開關：按了直接生效（送出的是已儲存的設定，不會把還沒儲存的修改一起存進去）。 */
  const toggle = async (enabled: boolean) => {
    setOn(enabled);
    setSwitching(true);
    try {
      await api("PUT", "/admin/cover-ai", { ...saved, enabled });
      q.reload();
      flashText(enabled ? "AI 挑封面已開啟" : "AI 挑封面已關閉，手上正在挑的這支做完就停");
    } catch (e) {
      setOn(!enabled);
      flashText((e as Error).message);
    } finally {
      setSwitching(false);
    }
  };
  const discard = () => setSt(saved);
  useUnsavedPrompt({ dirty, save, discard });
  const runNow = async () => {
    setRunning(true);
    try {
      const r = await api<{ done: number; failed: number; stopped: string }>("POST", "/admin/cover-ai/run");
      flashText(`挑好 ${r.done} 支${r.failed ? `、失敗 ${r.failed} 支` : ""}${r.stopped ? `（${r.stopped}）` : ""}`);
      q.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setRunning(false);
    }
  };
  const resetAll = async (scope: "lessons" | "locker") => {
    const label = scope === "lessons" ? "課程教材" : "Line儲存櫃影片檔";
    const n = scope === "lessons" ? d.lessons.done + d.lessons.failed : d.locker.done + d.locker.failed;
    // 兩層確認（杜杜龍 2026-12-22）：第一層說明影響，第二層要打字輸入 ok。
    if (!(await confirmAsk(`${label}全部重挑？`, `最多 ${n} 支已挑過的影片會重新排隊，全部重跑一次，會再花一次 AI 費用和 Cloudflare 額度。\n你手動選過的封面不會動。`, "下一步"))) return;
    if (!(await confirmDanger("最後確認", `真的要把${label}全部重挑嗎？開始後，AI 換掉的封面不能一鍵還原。`, "全部重挑"))) return;
    try {
      const r = await api<{ queued: number }>("POST", "/admin/cover-ai/reset", { scope });
      flashText(`${label}已重新排隊 ${r.queued} 支（分天重挑，挑好之前封面維持現在那一張；手動選過的不動）`);
      q.reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用 AI 挑封面" />
      </Screen>
    );
  if (q.loading && !q.data) return <LoadingView />;
  if (q.error || !q.data) return <ErrorView message={q.error ?? "讀取失敗"} onRetry={q.reload} />;
  const d = q.data;
  const left = d.lessons.waiting + d.locker.waiting;
  const days = Math.ceil(left / Math.max(1, saved.dailyMax));
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: minTouch }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText style={{ fontWeight: "800" }}>{on ? "AI 挑封面：開啟中" : "AI 挑封面：已關閉"}</AppText>
            <AppText variant="caption" tone="muted">{on ? "每 10 分鐘自動挑一輪。關閉後全部停止，不再花費用。" : "不會再自動挑，也不能重挑。已挑好的封面不變，仍可改選。"}</AppText>
          </View>
          <Switch value={on} disabled={switching} onValueChange={(v) => void toggle(v)} trackColor={{ false: c.border, true: c.accent }} thumbColor="#fff" accessibilityLabel="AI 挑封面總開關" />
        </View>
      </Card>
      <NoticeBox text="AI 從每支影片平均抽幾格畫面 → 先刪掉全黑、模糊的 → 找人 → 視覺 AI 評分（臉清楚、表情自然、畫面清晰、字卡加分、沒被擋住）→ 留前 5 名，第 1 名自動當封面。編輯教材時可以從 5 張裡改選。順位：手動上傳的封面＞你指定的那一格＞AI 挑的＞開始時間＋20 秒。" />
      <Fold title="進度" subtitle={`教材 ${d.lessons.done}／${d.lessons.total}・儲存櫃影片 ${d.locker.done}／${d.locker.total}・今天 ${d.today} 支`} defaultOpen>
        <View style={{ gap: 6 }}>
          <AppText>{`課程教材（YouTube／Mux）：挑好 ${d.lessons.done}、排隊 ${d.lessons.waiting}、失敗 ${d.lessons.failed}（共 ${d.lessons.total} 支；另有 ${d.lessons.manual} 支有上傳封面或指定那一格，不用 AI 挑）`}</AppText>
          <AppText>{`Line儲存櫃／檔案下載影片檔（100MB 內）：挑好 ${d.locker.done}、排隊 ${d.locker.waiting}、失敗 ${d.locker.failed}（共 ${d.locker.total} 支）`}</AppText>
          <AppText tone="muted" variant="caption">{!on ? "功能已關閉，排隊中的影片先不挑。" : left ? `照目前每天上限 ${saved.dailyMax} 支，大約 ${days} 天挑完（AI 額度用完會自動停、隔天繼續）。` : "全部都挑好了，新上架的影片會自動挑。"}</AppText>
          <Button label={running ? "挑選中（最多約 2 分鐘）…" : "立即跑一批（2 支）"} icon="play-outline" loading={running} disabled={running || !on} onPress={() => void runNow()} />
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button label="教材全部重挑" variant="secondary" disabled={!on} onPress={() => void resetAll("lessons")} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="影片檔全部重挑" variant="secondary" disabled={!on} onPress={() => void resetAll("locker")} />
            </View>
          </View>
        </View>
      </Fold>
      <Card>
        <View style={{ gap: space.md }}>
          <AppText style={{ fontWeight: "800" }}>挑哪些影片</AppText>
          <Check label="課程教材的 YouTube／Mux 影片" value={st.lessons} onChange={(lessons) => set({ lessons })} />
          <Check label="Line儲存櫃／檔案下載的影片檔" value={st.locker} onChange={(locker) => set({ locker })} />
          <AppText style={{ fontWeight: "800" }}>怎麼挑</AppText>
          <NumRow title="每支影片抽幾格" hint="在影片（或剪輯區間）裡平均抽這麼多格畫面來比，可以填 4～16，預設 10。越多越可能挑到好畫面，但越慢。Line儲存櫃影片檔最多 6 格。" unit="格" value={st.samples} max={16} onChange={(samples) => set({ samples })} />
          <NumRow title="跳過片頭片尾" hint="片頭、片尾常是黑畫面或字幕，頭尾各跳過這個比例，可以填 0～20，預設 5。" unit="%" value={st.edgePct} max={20} onChange={(edgePct) => set({ edgePct })} />
          <NumRow title="送給 AI 評分幾格" hint="先用免費的方法（畫面清不清楚、有沒有人）排出前幾名，再送給視覺 AI 細看。可以填 1～8，預設 5。越多越準，但越耗 AI 額度。" unit="格" value={st.aiCount} max={8} onChange={(aiCount) => set({ aiCount })} />
          <Check label="找人（物件偵測）" value={st.personDetect} onChange={(personDetect) => set({ personDetect })} />
          <AppText variant="caption" tone="muted">找出畫面裡的人：人太小、被畫面邊緣切掉、前景有大大的後腦勺都會扣分。幾乎不耗額度。</AppText>
          {d.claudeModel ? <AppText style={{ fontWeight: "700" }}>{`目前評分用的是 ${d.claudeModel}（AI 中心開著 Claude 模式）。下面的模型只有切回 Cloudflare 模式才會用到。`}</AppText> : null}
          <Select label={d.claudeModel ? "Cloudflare 模式時用的 AI 模型" : "評分用的 AI 模型"} value={st.model} options={COVER_AI_MODELS.map((m) => ({ key: m.id, label: m.name }))} onChange={(model) => set({ model })} />
          <AppText style={{ fontWeight: "800" }}>各項分數的比重</AppText>
          <AppText variant="caption" tone="muted">每一項 0～50，數字越大越重要；0＝不看這一項。總分會換算成 0～100 分。</AppText>
          {COVER_AI_WEIGHT_LABELS.map((w) => (
            <NumRow key={w.key} title={w.label} hint={w.hint} unit="" value={st.weights[w.key]} max={50} onChange={(v) => setW(w.key, v)} />
          ))}
          <Field label="額外交代 AI 的話（可留空）" value={st.extraPrompt} onChange={(extraPrompt) => set({ extraPrompt })} multiline hint="例如「優先選講者面對鏡頭微笑的畫面」。最多 300 字。" />
          <AppText style={{ fontWeight: "800" }}>速度與額度</AppText>
          <NumRow title="每一輪最多挑幾支" hint="排程每 10 分鐘一輪。YouTube 一支大約要 1 分鐘。可以填 1～20，預設 3。" unit="支" value={st.perRun} max={20} onChange={(perRun) => set({ perRun })} />
          <NumRow title="每一輪最多花幾分鐘" hint="超過就留到下一輪，不拖慢其他排程工作。可以填 1～8，預設 3。" unit="分鐘" value={st.budgetMin} max={8} onChange={(budgetMin) => set({ budgetMin })} />
          <NumRow title="每天最多挑幾支" hint="分天跑完，不一次用光每天的 AI 免費額度（全站 AI 功能共用）。可以填 1～2000，預設 150。" unit="支" value={st.dailyMax} max={2000} onChange={(dailyMax) => set({ dailyMax })} />
        </View>
      </Card>
      <Fold title="最近挑選結果" subtitle={`最近 ${d.recent.length} 筆，點候選畫面可以直接改選`}>
        {d.recent.length ? (
          d.recent.map((r) => (
            <View key={r.target} style={{ gap: 4, paddingVertical: space.sm }}>
              <AppText style={{ fontWeight: "800" }} numberOfLines={2}>
                {r.title}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>{`${r.sub ?? ""}・${when(r.at)}・${r.status === "fail" ? `失敗：${r.note}` : r.note}`}</AppText>
              <CoverAiPicker target={r.target} pick={r} off={!on} compact onChanged={q.reload} />
            </View>
          ))
        ) : (
          <AppText tone="muted">還沒有挑選結果。</AppText>
        )}
      </Fold>
    </Screen>
  );
}
