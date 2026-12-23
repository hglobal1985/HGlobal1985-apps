import { useState, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { api } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Pill, Screen, Section, SettingsFooter } from "@/ui";

type Kind = "speech" | "text" | "embedding" | "vision";
type Mode = "claude" | "cloudflare";
type Model = { id: string; name: string; vendor: string; kind: Kind; cost: string; costLevel: "低" | "中" | "高"; strengths: string; bestFor: string; needsKey: boolean };
type Job = { key: string; label: string; desc: string; kind: Kind; default: string; uses: string[] };
/** 不在這頁選模型的 AI 工作（AI 挑封面、逐字稿校對…）：顯示現在用的模型與狀態，點了去它自己的設定頁。 */
type ExtraJob = { key: string; after: string; label: string; desc: string; uses: string[]; route: string; routeLabel: string; engine: string; model: string; on: boolean; note: string };
type Usage = {
  mode: Mode;
  autoOffAt: string;
  autoOffReason: string;
  probeAt: string;
  autoReturn: boolean;
  claudeEffort: string;
  claudeEfforts: { key: string; label: string }[];
  claudeJobs: string[];
  claude: { month: string; spentUsd: number; totalUsd: number; freeUsd: number; model: string };
  capEnabled: boolean;
  dailyCap: number;
  day: string;
  used: number;
  freeDaily: number;
  stopped: boolean;
  capChoices: number[];
};
type KeyInfo = { key: string; label: string; ready: boolean; need: string; steps: string };
type Data = { jobs: Job[]; extra: ExtraJob[]; models: Model[]; selection: Record<string, string>; effective: Record<string, string>; usage: Usage; keys: KeyInfo[] };
const KIND_LABEL: Record<Kind, string> = { speech: "語音轉文字", text: "文字整理", embedding: "語意搜尋", vision: "圖片辨識" };
type SettingsDraft = Partial<Pick<Usage, "dailyCap" | "capEnabled" | "autoReturn" | "claudeEffort">>;

const twTime = (iso: string) => (iso ? new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "");

/** Claude 免費額度（杜杜龍 2026-12-23「要顯示 claude 免費額度只有100美元，滿了會自動暫停，然後需要另外儲值付費，標示清楚」）：總額、已用、還剩，和用滿之後會怎樣。 */
function ClaudeQuota({ claude, autoReturn }: { claude: Usage["claude"]; autoReturn: boolean }) {
  const { c } = useTheme();
  const left = claude.freeUsd - claude.totalUsd;
  const near = left <= claude.freeUsd * 0.2;
  const usd = (n: number) => `${n.toFixed(2)} 美元`;
  return (
    <>
      <AppText variant="callout" tone="muted">Claude 免費額度（總共 {claude.freeUsd} 美元）</AppText>
      <AppText variant="headline">已用約 {usd(claude.totalUsd)} ／ {claude.freeUsd} 美元</AppText>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: c.border, overflow: "hidden" }}>
        <View style={{ height: 10, width: `${Math.min(100, (claude.totalUsd / claude.freeUsd) * 100)}%`, backgroundColor: near ? c.dangerFill : c.accent }} />
      </View>
      <AppText variant="callout" style={{ fontWeight: "700", color: near ? c.danger : c.text }}>{left > 0 ? `還剩約 ${usd(left)}` : "估算已經用滿，Claude 隨時會自動暫停"}</AppText>
      <NoticeBox tone="warning" text={`免費額度只有 ${claude.freeUsd} 美元。用滿後 Claude 會自動暫停：能改用 Cloudflare 的工作自動改用，逐字稿校稿會先停下。要繼續用 Claude，需要另外到 Anthropic 後台儲值付費${autoReturn ? "，儲值後系統會自動切回 Claude" : "，儲值後請按上面的「Claude」切回來"}。`} />
      <AppText variant="caption" tone="muted">這個月（{claude.month}）用了約 {usd(claude.spentUsd)}。金額是程式依牌價估算，實際以 Anthropic 後台為準。</AppText>
    </>
  );
}

/**
 * AI 中心（超級管理員，杜杜龍 2026-12-16）：全站 AI 的總控台。
 * 最上面一鍵切換「Claude 模式／Cloudflare 免費模式」（立刻生效）；Claude 額度用完系統會自動切回 Cloudflare，每天試一次恢復就自動切回。
 * 下面依序是用量、各項工作現在用的模型（Cloudflare 模式時可選模型）、金鑰與連線、模型總表；除了模式切換，其他修改按下方「儲存」才生效。
 */
export default function AiCenterScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const isSuper = canUseSuperPage(member, "admin/ai-models"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const { data, error, loading, reload } = useApi<Data>(isSuper ? "/admin/ai-models" : null);
  const [view, setView] = useState<Data | null>(null);
  const [sel, setSel] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [sdraft, setSdraft] = useState<SettingsDraft>({});
  const [saving, setSaving] = useState(false);
  const d = view ?? data ?? null;
  const selDirty = !!sel && !!d && JSON.stringify(sel) !== JSON.stringify(d.selection);
  const setDirty = !!d && (Object.keys(sdraft) as (keyof SettingsDraft)[]).some((k) => sdraft[k] !== d.usage[k]);
  const dirty = selDirty || setDirty;
  const commitRef = useRef<() => Promise<boolean>>(async () => true);
  useUnsavedPrompt({ dirty, save: () => commitRef.current(), discard: () => (setSel(null), setSdraft({})) });
  if (!isSuper)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用 AI 中心" />
      </Screen>
    );
  const current = sel ?? d?.selection ?? {};
  const u = d ? { ...d.usage, ...sdraft } : undefined;
  const claudeKey = d?.keys.find((k) => k.key === "anthropic");
  const modelName = (id: string) => d?.models.find((m) => m.id === id)?.name ?? id;
  const apply = (r: Data) => {
    setView(r);
    reload();
  };

  const switchMode = async (to: Mode) => {
    if (!u || u.mode === to || switching) return;
    const ok = await confirmSheet(
      to === "claude"
        ? { title: "切換到 Claude 模式？", message: `能用 Claude 的 AI 工作（圖片辨識、關鍵字與文字整理、逐字稿校對、AI 挑封面）全部改用 ${modelName(u.claude.model)}，立刻生效。額度用完時系統會自動切回 Cloudflare 免費模型。`, confirmLabel: "切換到 Claude" }
        : { title: "切換回 Cloudflare 免費模式？", message: "全部 AI 工作改回 Cloudflare 免費模型，立刻生效。你自己切回的，系統不會再自動切到 Claude。", confirmLabel: "切換回 Cloudflare" },
    );
    if (!ok) return;
    setSwitching(true);
    setMsg(null);
    try {
      apply(await api<Data>("PUT", "/admin/ai-models", { settings: { mode: to } }));
      setMsg({ tone: "success", text: to === "claude" ? "已切換到 Claude 模式。" : "已切換回 Cloudflare 免費模式。" });
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setSwitching(false);
    }
  };
  const testKey = async (k: KeyInfo) => {
    setTesting(k.key);
    setMsg(null);
    try {
      const r = await api<{ message: string; view: Data }>("POST", "/admin/ai-models/test", { target: k.key });
      setView(r.view);
      setMsg({ tone: "success", text: r.message });
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setTesting(null);
    }
  };
  const commit = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      apply(await api<Data>("PUT", "/admin/ai-models", { ...(setDirty ? { settings: sdraft } : {}), ...(selDirty && sel ? { selection: sel } : {}) }));
      setSel(null);
      setSdraft({});
      setMsg({ tone: "success", text: "已儲存。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  commitRef.current = commit;
  const draft = (s: SettingsDraft) => setSdraft((x) => ({ ...x, ...s }));
  const chip = (on: boolean, label: string, onPress: () => void, flex = true) => (
    <Pressable key={label} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => (on ? undefined : onPress())} style={[styles.chip, flex ? { flex: 1 } : null, { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent" }]}>
      <AppText variant="callout" style={{ fontWeight: on ? "700" : "400" }}>
        {label}
      </AppText>
    </Pressable>
  );

  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void commit()} onDiscard={() => (setSel(null), setSdraft({}))} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      {error && !d ? <ErrorView message={error} onRetry={reload} /> : null}
      {loading && !d ? <LoadingView /> : null}
      {d && u ? (
        <>
          {/* ① AI 模式：一鍵切換（立刻生效，不用按儲存） */}
          <Card style={{ gap: space.md, borderWidth: 2, borderColor: c.accent }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Ionicons name={u.mode === "claude" ? "sparkles" : "cloud-outline"} size={28} color={c.accent} />
              <View style={{ flex: 1 }}>
                <AppText variant="caption" tone="muted">
                  目前的 AI 模式
                </AppText>
                <AppText variant="title" style={{ fontWeight: "800" }}>
                  {u.mode === "claude" ? `Claude 模式（${modelName(u.claude.model)}）` : "Cloudflare 免費模式"}
                </AppText>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {(["claude", "cloudflare"] as const).map((m) => {
                const on = u.mode === m;
                const locked = m === "claude" && !claudeKey?.ready;
                return (
                  <Pressable key={m} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: locked }} disabled={locked || switching} onPress={() => void switchMode(m)} style={[styles.modeBtn, { opacity: locked ? 0.45 : 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : "transparent" }]}>
                    <Ionicons name={m === "claude" ? "sparkles-outline" : "cloud-outline"} size={22} color={on ? c.textOnAccent : c.text} />
                    <AppText variant="headline" style={{ color: on ? c.textOnAccent : c.text, fontWeight: "800" }}>
                      {m === "claude" ? "Claude" : "Cloudflare"}
                    </AppText>
                    <AppText variant="caption" style={{ color: on ? c.textOnAccent : c.textMuted }}>
                      {m === "claude" ? (locked ? "還沒設定金鑰" : `品質最好，免費額度共 ${u.claude.freeUsd} 美元`) : "免費，每天有額度"}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            {u.autoOffAt ? (
              <View style={{ backgroundColor: c.warningSoft, borderRadius: radius.md, padding: space.md, gap: space.xs }}>
                <AppText variant="callout" style={{ color: c.warning, fontWeight: "700" }}>
                  Claude 額度用完，系統在 {twTime(u.autoOffAt)} 自動切回 Cloudflare
                </AppText>
                <AppText variant="caption" tone="muted">
                  {u.autoReturn ? `每天會自動試一次，額度恢復就自動切回 Claude。${u.probeAt ? `上次試：${twTime(u.probeAt)}` : ""}` : "已關閉自動切回；要再用 Claude 請按上面的「Claude」。"}
                </AppText>
              </View>
            ) : null}
            <AppText variant="caption" tone="muted">
              Claude 模式：能用 Claude 的工作統一用 {modelName(u.claude.model)}，免費額度共 {u.claude.freeUsd} 美元，用滿會自動暫停、切回 Cloudflare 並通知你，要繼續用需要另外儲值付費。逐字稿、語意搜尋 Claude 做不到，固定用 Cloudflare。
            </AppText>
            <AppText variant="callout">Claude 投入程度</AppText>
            <View style={styles.chips}>{(u.claudeEfforts ?? []).map((e) => chip(u.claudeEffort === e.key, e.label, () => draft({ claudeEffort: e.key })))}</View>
            <AppText variant="caption" tone="muted">
              越高想得越仔細，但越慢、越花額度。抄寫海報文字、整理欄位這類工作用「低」就很準，建議維持低；發現辨識常出錯再調高。
            </AppText>
            <AppText variant="callout">額度恢復時自動切回 Claude</AppText>
            <View style={styles.chips}>
              {chip(u.autoReturn, "開（建議）", () => draft({ autoReturn: true }))}
              {chip(!u.autoReturn, "關", () => draft({ autoReturn: false }))}
            </View>
          </Card>

          {/* ② 用量 */}
          <Section fold title="用量">
            <Card>
              <ClaudeQuota claude={u.claude} autoReturn={u.autoReturn} />
            </Card>
            <Card>
              <AppText variant="callout" tone="muted">
                Cloudflare 今天
              </AppText>
              <AppText variant="headline">
                {u.used.toLocaleString()} ／ {u.dailyCap.toLocaleString()} 點{u.stopped ? "　已自動停止" : ""}
              </AppText>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: c.border, overflow: "hidden" }}>
                <View style={{ height: 10, width: `${Math.min(100, (u.used / u.dailyCap) * 100)}%`, backgroundColor: u.stopped ? c.dangerFill : c.accent }} />
              </View>
              <AppText variant="callout">限制在免費額度內（用完自動停止）</AppText>
              <View style={styles.chips}>
                {chip(u.capEnabled, "開（建議）", () => draft({ capEnabled: true }))}
                {chip(!u.capEnabled, "關", () => draft({ capEnabled: false }))}
              </View>
              <AppText variant="caption" tone={u.capEnabled ? "muted" : undefined} style={u.capEnabled ? undefined : { color: c.danger }}>
                {u.capEnabled ? `Cloudflare 每天免費 ${u.freeDaily.toLocaleString()} 點，用到下面的上限就停止，明天早上 8:00（台灣時間）自動恢復。` : "已關閉：不會自動停止，超過免費額度的部分 Cloudflare 會計費（每 1,000 點 US$0.011）。"}
              </AppText>
              <View style={{ opacity: u.capEnabled ? 1 : 0.45, gap: space.sm }} pointerEvents={u.capEnabled ? "auto" : "none"}>
                <AppText variant="callout">每天最多用</AppText>
                <View style={styles.chips}>{u.capChoices.map((n) => chip(u.dailyCap === n, n.toLocaleString(), () => draft({ dailyCap: n }), false))}</View>
              </View>
            </Card>
          </Section>

          {/* ③ 各項工作 */}
          <Section fold title="各項 AI 工作">
            <AppText variant="caption" tone="muted">
              每一項工作現在實際用的模型。Claude 模式時能用 Claude 的工作統一用 Claude；下面選的是 Cloudflare 模式（以及 Claude 額度用完後）要用的免費模型。
            </AppText>
            {workList(d).map((w) => {
              if ("after" in w) return <ExtraCard key={w.key} job={w} />;
              const job = w;
              const claudeOk = u.claudeJobs.includes(job.key);
              const viaClaude = u.mode === "claude" && claudeOk;
              const effective = d.effective[job.key] ?? current[job.key];
              const isOpen = open === `job:${job.key}`;
              return (
                <Card key={job.key} style={{ gap: space.sm }}>
                  <Pressable accessibilityRole="button" onPress={() => setOpen(isOpen ? null : `job:${job.key}`)} style={{ gap: space.xs, minHeight: minTouch }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                      <AppText variant="headline" style={{ flex: 1 }}>
                        {job.label}
                      </AppText>
                      <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
                      <Pill label={viaClaude ? "Claude" : "Cloudflare"} />
                      <AppText variant="callout" style={{ flexShrink: 1 }}>
                        {modelName(effective)}
                      </AppText>
                    </View>
                    <AppText variant="caption" tone="muted">
                      用在：{(job.uses ?? []).join("、")}
                    </AppText>
                    {!claudeOk ? (
                      <AppText variant="caption" tone="muted">
                        只能用 Cloudflare（Claude 沒有{KIND_LABEL[job.kind]}功能）
                      </AppText>
                    ) : null}
                  </Pressable>
                  {isOpen ? (
                    <>
                      <AppText variant="caption" tone="muted">
                        {job.desc}
                      </AppText>
                      <AppText variant="callout">Cloudflare 模型</AppText>
                      {d.models
                        .filter((m) => m.kind === job.kind && !m.needsKey)
                        .map((m) => {
                          const on = current[job.key] === m.id;
                          return (
                            <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => (on ? undefined : setSel({ ...current, [job.key]: m.id }))} style={[styles.opt, { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent" }]}>
                              <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={24} color={on ? c.accent : c.textMuted} />
                              <View style={{ flex: 1 }}>
                                <AppText variant="headline">
                                  {m.name}
                                  {m.id === job.default ? "（預設）" : ""}
                                </AppText>
                                <AppText variant="caption" tone="muted">
                                  花費：{m.costLevel}　{m.bestFor}
                                </AppText>
                              </View>
                            </Pressable>
                          );
                        })}
                    </>
                  ) : null}
                </Card>
              );
            })}
          </Section>

          {/* ④ 金鑰與連線 */}
          <Section fold title="金鑰與連線">
            <Card>
              {d.keys.map((k) => (
                <View key={k.key} style={{ gap: space.sm }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                    <Ionicons name={k.ready ? "checkmark-circle" : "alert-circle-outline"} size={24} color={k.ready ? c.accent : c.danger} />
                    <View style={{ flex: 1 }}>
                      <AppText variant="headline">{k.label}</AppText>
                      <AppText variant="caption" tone="muted">
                        {k.ready ? "已設定" : "尚未設定"}　{k.need}
                      </AppText>
                    </View>
                    <Pressable accessibilityRole="button" disabled={!k.ready || testing !== null} onPress={() => void testKey(k)} style={[styles.chip, { borderColor: c.border, opacity: k.ready ? 1 : 0.45 }]}>
                      <AppText variant="callout">{testing === k.key ? "測試中…" : "測試連線"}</AppText>
                    </Pressable>
                  </View>
                  <Pressable accessibilityRole="button" onPress={() => setOpen(open === k.key ? null : k.key)} style={{ minHeight: minTouch, justifyContent: "center" }}>
                    <AppText variant="callout" style={{ color: c.accent }}>
                      {open === k.key ? "收起設定步驟 ▴" : "設定步驟 ▾"}
                    </AppText>
                  </Pressable>
                  {open === k.key ? (
                    <AppText variant="caption" tone="muted">
                      {k.steps}
                    </AppText>
                  ) : null}
                </View>
              ))}
              <AppText variant="caption" tone="muted">
                金鑰一律由你在 Cloudflare 後台設定，這裡只顯示「有沒有設定」。測試連線會用掉極少量額度。
              </AppText>
            </Card>
          </Section>

          {/* ⑤ 模型總表 */}
          <Section fold title="AI 模型總表">
            <AppText variant="caption" tone="muted">
              花費為約略估計，實際以各家官方牌價為準。
            </AppText>
            {d.models.map((m) => (
              <Card key={m.id} style={{ gap: space.xs }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
                  <AppText variant="headline" style={{ fontWeight: "800", flexShrink: 1 }}>
                    {m.name}
                  </AppText>
                  <Pill label={KIND_LABEL[m.kind]} />
                </View>
                <AppText variant="caption" tone="muted">
                  {m.vendor}
                </AppText>
                {[
                  ["花費", `【${m.costLevel}】${m.cost}`],
                  ["專長特性", m.strengths],
                  ["適合用途", m.bestFor],
                ].map(([k, v]) => (
                  <View key={k} style={{ gap: 2 }}>
                    <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>
                      {k}
                    </AppText>
                    <AppText variant="callout">{v}</AppText>
                  </View>
                ))}
              </Card>
            ))}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

/** 照 after 把不能選模型的工作排進清單（after 也可以指向另一個 extra）。 */
function workList(d: Data): (Job | ExtraJob)[] {
  const extra = d.extra ?? [];
  const tail = (key: string): ExtraJob[] => extra.filter((x) => x.after === key).flatMap((x) => [x, ...tail(x.key)]);
  return d.jobs.flatMap((j) => [j, ...tail(j.key)]);
}

function ExtraCard({ job }: { job: ExtraJob }) {
  const { c } = useTheme();
  return (
    <Card style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${job.label}，到「${job.routeLabel}」設定`} onPress={() => router.push(`/${job.route}` as never)} style={{ gap: space.xs, minHeight: minTouch }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <AppText variant="headline" style={{ flex: 1 }}>
            {job.label}
          </AppText>
          <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap", opacity: job.on ? 1 : 0.5 }}>
          <Pill label={job.engine} />
          <AppText variant="callout" style={{ flexShrink: 1 }}>
            {job.model}
          </AppText>
        </View>
        {job.note ? (
          <AppText variant="caption" style={{ color: c.danger, fontWeight: "700" }}>
            {job.note}
          </AppText>
        ) : null}
        <AppText variant="caption" tone="muted">
          用在：{(job.uses ?? []).join("、")}
        </AppText>
        <AppText variant="caption" tone="muted">
          {job.desc}點一下到「{job.routeLabel}」設定。
        </AppText>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  modeBtn: { flex: 1, minHeight: 88, alignItems: "center", justifyContent: "center", gap: 2, borderWidth: 2, borderRadius: radius.lg, padding: space.sm },
  opt: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: minTouch + 8, paddingHorizontal: space.md, paddingVertical: space.sm, borderWidth: 1, borderRadius: radius.md },
  chips: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
  chip: { minHeight: minTouch, paddingHorizontal: space.lg, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md },
});
