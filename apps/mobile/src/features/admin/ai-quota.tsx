import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AI_CAP_DEFAULT, AI_CAP_MAX, AI_FREE_DAILY, AI_NEURONS_PER_MINUTE, AI_WAIT_TEXT, api, capExtraUsd, moneyText, type AiQuotaView, type AiQuote } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { usePoll } from "@/lib/poll";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Field, NoticeBox, Pill } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const num = (n: number) => n.toLocaleString("en-US");
const minText = (m: number) => (m >= 60 ? `${num(Math.floor(m / 60))} 小時${Math.round(m % 60) ? ` ${Math.round(m % 60)} 分` : ""}` : `${Math.round(m)} 分鐘`);
/** 點數換成大約可以轉幾分鐘錄音。 */
const asMinutes = (neurons: number) => minText(Math.floor(Math.max(0, neurons) / AI_NEURONS_PER_MINUTE));

/** 「需付費」按鈕一律用這個字（杜杜龍 2026-12-24 指定），按了只會打開確認視窗，按同意才會花錢。 */
export const PAY_LABEL = "需付費";

/** 一列「左邊名稱、右邊數字」。 */
function Line({ name, value, sub }: { name: string; value: string; sub?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.sm, gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
        <AppText variant="callout" tone="muted" style={{ flex: 1 }}>{name}</AppText>
        <AppText variant="callout" style={{ fontWeight: "700", flexShrink: 1, textAlign: "right" }}>{value}</AppText>
      </View>
      {sub ? <AppText variant="caption" tone="muted">{sub}</AppText> : null}
    </View>
  );
}

/**
 * AI 每日用量上限的小區塊（杜杜龍 2026-12-24；AI 中心與逐字稿批次兩頁共用同一個）：今天用了多少、上限、排隊幾支、這個月多花多少；
 * 可以改上限（先列出「原本 → 改成」，按「確認修改」才生效）、按「需付費」當天做完（先看幾支、多長、最高金額，按同意才執行）。
 * 每 15 秒更新一次，切到別的地方就停。規則見 docs/rules/ai-center.md「每日用量上限」。
 */
export function AiQuotaCard({ onChanged }: { onChanged?: () => void }) {
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, reload } = useApi<AiQuotaView>("/admin/ai-quota");
  usePoll(reload);
  const [capOpen, setCapOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // 動到錢的只有超級管理員本人可以按；另外開放看這一頁的人只能看
  const boss = !!member?.titles.includes("超級管理員");
  const done = () => (reload(), onChanged?.());
  if (!data) return <Card>{error ? <NoticeBox tone="danger" text={`讀不到 AI 額度：${error}`} /> : <AppText tone="muted">讀取 AI 額度中…</AppText>}</Card>;
  const q = data;
  const pct = q.cap ? Math.min(100, (q.used / q.cap) * 100) : 100;
  const waiting = q.queue.wait + q.queue.queue;
  const tone = !q.readable || q.full ? "danger" : pct >= 80 ? "warning" : "success";
  const color = tone === "danger" ? c.dangerFill : tone === "warning" ? c.warning : c.accent;
  const g = q.grant;
  const stop = async () => {
    setMsg(null);
    try {
      await api("POST", "/admin/ai-quota/stop", { id: g!.id });
      flashText("已停止付費，沒做完的改用每天的免費額度");
      done();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <AppText variant="headline" style={{ flex: 1, fontWeight: "800" }}>AI 每日用量上限</AppText>
        <Pill tone={tone} label={!q.readable ? "全部 AI 已停" : q.full ? "今天用完了" : `用了 ${Math.round(pct)}%`} />
      </View>
      {!q.readable ? <NoticeBox tone="danger" text="讀不到每日上限的設定，為了不亂花錢，全部 AI 都先停下來了。按「改每日上限」重新設定一次就會恢復。" /> : null}
      <AppText variant="title" style={{ fontWeight: "800" }}>
        {num(q.used)}
        <AppText variant="callout" tone="muted">{`　／ 上限 ${num(q.cap)} 點`}</AppText>
      </AppText>
      <View style={{ height: 12, borderRadius: 6, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
        <View style={{ height: 12, borderRadius: 6, width: `${pct}%`, backgroundColor: color }} />
      </View>
      {q.readable && q.full && waiting ? <NoticeBox tone="warning" text={`${AI_WAIT_TEXT}。排隊中 ${num(waiting)} 支。`} /> : null}
      <AppText variant="caption" tone="muted">
        {q.full ? "" : `今天大約還可以轉 ${asMinutes(q.trCap - q.used)}的錄音。`}逐字稿最多用到 {num(q.trCap)} 點，其餘留給別的 AI 功能。每天早上 8:00 重新計算。
      </AppText>
      <Line name="排隊" value={`${num(waiting)} 支${q.queue.doing ? `（另外 ${q.queue.doing} 支正在做）` : ""}`} />
      <Line name="這個月估計多花" value={moneyText(q.month.usd)} sub={`超過免費額度的部分，每月最多 US$${q.month.capUsd.toFixed(2)}。每月 1 號早上 8:00 重新計算。${q.paidToday ? `今天付費用了 ${num(q.paidToday)} 點。` : ""}`} />
      {g ? (
        <View style={{ borderWidth: 1, borderColor: c.warning, borderRadius: radius.md, padding: space.md, gap: space.xs, backgroundColor: c.warningSoft }}>
          <AppText variant="callout" style={{ fontWeight: "800" }}>{g.status === "active" ? "付費進行中" : g.status === "spent" ? "付費已用到你同意的金額，停止了" : "這次付費已結束"}</AppText>
          <AppText variant="callout">已完成 {g.filesDone}／{g.files} 支，用了 US${g.usedUsd.toFixed(2)}，最多 US${g.maxUsd.toFixed(2)}</AppText>
          {g.status !== "active" && g.filesDone < g.files ? <AppText variant="caption" tone="muted">沒做完的 {g.files - g.filesDone} 支會用每天的免費額度接著做。</AppText> : null}
          {g.status === "active" ? <Button label="停止付費" icon="stop-outline" variant="secondary" disabled={!boss} onPress={() => void stop()} /> : null}
        </View>
      ) : null}
      {msg ? <NoticeBox tone="danger" text={msg} /> : null}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}><Button label="改每日上限" icon="options-outline" variant="secondary" fullWidth disabled={!boss} onPress={() => setCapOpen(true)} /></View>
        <View style={{ flex: 1 }}><Button label={PAY_LABEL} sub="今天就做完" icon="cash-outline" variant="secondary" fullWidth disabled={!boss || !waiting} onPress={() => setPayOpen(true)} /></View>
      </View>
      {!boss ? <AppText variant="caption" tone="muted">改上限和付費只有超級管理員可以按。</AppText> : !waiting ? <AppText variant="caption" tone="muted">「{PAY_LABEL}」：有檔案在排隊時才能按。</AppText> : null}
      {capOpen ? <CapSheet q={q} onClose={() => setCapOpen(false)} onDone={() => (setCapOpen(false), done())} /> : null}
      {payOpen ? <PaySheet waiting={waiting} onClose={() => setPayOpen(false)} onDone={() => (setPayOpen(false), done())} /> : null}
    </Card>
  );
}

function Choice({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent" }]}>
      <AppText variant="callout" style={{ fontWeight: on ? "700" : "400" }}>{label}</AppText>
    </Pressable>
  );
}

/** 改每日上限：即時列出「原本 → 改成」；超過 9,000 點先寫明每天最多可能多花多少錢；按「確認修改」才生效。 */
function CapSheet({ q, onClose, onDone }: { q: AiQuotaView; onClose: () => void; onDone: () => void }) {
  const { c } = useTheme();
  const [text, setText] = useState(String(q.cap));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const to = text ? Number(text) : NaN;
  const bad = !Number.isInteger(to) || to < 0 || to > AI_CAP_MAX;
  const dirty = text !== String(q.cap);
  const extra = bad ? 0 : capExtraUsd(to);
  const save = async () => {
    if (bad) return setError(`請填 0～${num(AI_CAP_MAX)} 的數字`);
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/admin/ai-quota/cap", { from: q.cap, to, ...(to > AI_CAP_DEFAULT ? { agreeUsd: extra } : {}) });
      flashText(`每日上限已改成 ${num(to)} 點`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title="改每日上限" onClose={onClose} onSave={() => void save()} saveLabel="確認修改" dirty={dirty} busy={busy} error={error}>
      <View style={{ borderWidth: 2, borderColor: dirty && !bad ? c.accent : c.border, borderRadius: radius.md, padding: space.md, gap: 4 }}>
        <AppText variant="caption" tone="muted">原本 → 改成</AppText>
        <AppText variant="title" style={{ fontWeight: "800" }}>{num(q.cap)} → {!dirty || bad ? "—" : num(to)} 點</AppText>
        {dirty && !bad ? <AppText variant="caption" tone="muted">一天大約 {asMinutes(q.cap)} → {asMinutes(to)}的錄音。</AppText> : null}
      </View>
      {dirty && !bad && to > AI_CAP_DEFAULT ? (
        <NoticeBox
          tone={extra > 0 ? "danger" : "warning"}
          text={
            extra > 0
              ? `會花錢：每天最多可能多花 ${moneyText(extra)}。Cloudflare 每天免費 ${num(AI_FREE_DAILY)} 點，超過的部分會自動計費，不會再一次一次問你。整個月合計最多 US$${q.month.capUsd.toFixed(2)}，到了就停。`
              : `每天最多可能多花 US$0.00：還在免費的 ${num(AI_FREE_DAILY)} 點以內，只是留給別的 AI 功能的更少。`
          }
        />
      ) : null}
      <View style={styles.chips}>{[5000, AI_CAP_DEFAULT, 20000, 50000].map((n) => <Choice key={n} on={to === n} label={`${num(n)}${n === AI_CAP_DEFAULT ? "（建議）" : ""}`} onPress={() => setText(String(n))} />)}</View>
      <Field label="或自己填（點）" numeric value={text} onChange={(v) => setText(v.replace(/\D/g, "").slice(0, 6))} hint={`填 0＝今天起全部 AI 都停。轉一小時錄音大約 ${num(Math.round(AI_NEURONS_PER_MINUTE * 60))} 點。`} />
    </EditSheet>
  );
}

/**
 * 「需付費」的確認視窗：列出幾支檔案、總長度、最高金額（美元與台幣），按「同意」才執行。
 * srcs＝指定的檔案（清單每一列的「需付費」）；沒給＝從排隊最前面選幾支。金額由伺服器算、伺服器強制，到了就停。
 */
export function PaySheet({ srcs, waiting = 0, onClose, onDone }: { srcs?: string[]; waiting?: number; onClose: () => void; onDone: () => void }) {
  const { c } = useTheme();
  const picks = [1, 5, 20, 100].filter((n) => n < waiting).concat(Math.min(1000, waiting));
  const [first, setFirst] = useState(Math.min(5, waiting));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ask = useQuote(srcs, first);
  const v = ask.quote;
  const agree = async () => {
    if (!v?.ok) return;
    setBusy(true);
    setFailed(null);
    try {
      await api("POST", "/admin/ai-quota/approve", { id: v.id, usd: v.maxUsd });
      flashText("已同意，馬上開始做");
      onDone();
    } catch (e) {
      setFailed((e as Error).message);
      setBusy(false);
      ask.again(); // 報價只能用一次：換一張新的，再按就會用新的
    }
  };
  return (
    <EditSheet title={`${PAY_LABEL}：今天就做完`} onClose={onClose} hideSave={!v?.ok} onSave={() => void agree()} saveLabel={v ? `同意，最多 US$${v.maxUsd.toFixed(2)}` : "同意"} busy={busy} error={failed ?? ask.error}>
      <AppText variant="callout">不付費的話，這些檔案會用每天的免費額度慢慢做完，不用錢。</AppText>
      {srcs ? null : (
        <>
          <AppText variant="callout" tone="muted">從排隊最前面做幾支</AppText>
          <View style={styles.chips}>{picks.map((n) => <Choice key={n} on={first === n} label={n === waiting ? `全部 ${num(n)} 支` : `${num(n)} 支`} onPress={() => setFirst(n)} />)}</View>
        </>
      )}
      {v ? (
        <View style={{ borderWidth: 2, borderColor: v.ok ? c.warning : c.border, borderRadius: radius.md, padding: space.md, gap: space.sm }}>
          <Row k="檔案" v={`${num(v.files)} 支`} />
          <AppText variant="caption" tone="muted" numberOfLines={3}>{v.names.join("、")}{v.files > v.names.length ? "…" : ""}</AppText>
          <Row k="總長度" v={`約 ${minText(v.minutes)}`} />
          <Row k="最高金額" v={`US$${v.maxUsd.toFixed(2)}`} />
          <AppText variant="title" style={{ fontWeight: "800", textAlign: "right" }}>約 NT${num(v.maxTwd)}</AppText>
        </View>
      ) : (
        <AppText tone="muted">{ask.error ? "" : "計算金額中…"}</AppText>
      )}
      {v?.unknown ? <AppText variant="caption" tone="muted">另外 {v.unknown} 支不知道長度，算不出金額，這次不做，會照樣排隊用免費額度。</AppText> : null}
      {v && !v.ok ? <NoticeBox tone="danger" text={v.why} /> : null}
      {v?.ok ? <AppText variant="caption" tone="muted">按「同意」才會開始花錢。最多只會花到上面的金額，到了就自動停，沒做完的改用免費額度。24 小時內有效。{v.reviewUsd ? `轉好後會自動請 Claude 校稿，另外大約用掉 US$${v.reviewUsd.toFixed(2)} 的 Claude 額度（不算在上面）。` : ""}</AppText> : null}
    </EditSheet>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
      <AppText variant="callout" tone="muted" style={{ flex: 1 }}>{k}</AppText>
      <AppText variant="headline" style={{ fontWeight: "800" }}>{v}</AppText>
    </View>
  );
}

/** 向伺服器要報價。換了支數或檔案就重要一張；舊的馬上拿掉，畫面上的金額一定是現在這一張的。 */
function useQuote(srcs: string[] | undefined, first: number): { quote: AiQuote | null; error: string | null; again: () => void } {
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const key = srcs ? srcs.join("|") : "";
  useEffect(() => {
    let live = true;
    setQuote(null);
    setError(null);
    api<AiQuote>("POST", "/admin/ai-quota/quote", srcs ? { srcs } : { first }).then(
      (r) => live && setQuote(r),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [key, first, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { quote, error, again: () => setN((x) => x + 1) };
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
  chip: { minHeight: minTouch, paddingHorizontal: space.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md },
});
