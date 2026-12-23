import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { api, GJ_NO_TR, type MediaTrCourse, type MediaTrList, type MediaTrOverview, type MediaTrSource, type MediaTrText } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Field, Icon, NoticeBox, Screen, Section, SegmentTabs } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { ReviewDiff, ReviewPanel, type ReviewTab } from "@/features/transcribe/review-panel";

type Group = "series" | "center" | "course";
type Row = { key: string; scope: Group; name: string; sub: string; total: number; done: number; active: number; failed: number; minutes: number; doneMinutes: number; courses: MediaTrCourse[] };

const STATUS: Record<string, string> = { none: "還沒做", queued: "排隊中", preparing: "準備聲音", working: "轉文字中", done: "已完成", paused: "額度用完，等明天", failed: "失敗", stopped: "已停止" };
const LIST_GROUPS = [{ key: "all", label: "全部" }, { key: "done", label: "已完成" }, { key: "doing", label: "進行中" }, { key: "none", label: "還沒做" }, { key: "bad", label: "異常" }, { key: "nocc", label: "沒有字幕" }];
const KIND: Record<string, string> = { audio: "聲音檔", mux: "影片", youtube: "YouTube" };
const minText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} 小時 ${Math.round(m % 60)} 分` : `${Math.round(m)} 分鐘`);
const usdText = (n: number) => `約 ${n < 0.1 ? n.toFixed(3) : n.toFixed(2)} 美元（約台幣 ${Math.max(1, Math.round(n * 32))} 元）`;
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;

/** 百分比橫條。 */
function Bar({ pct, tone = "accent" }: { pct: number; tone?: "accent" | "success" | "warning" }) {
  const { c } = useTheme();
  const p = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
      <View style={{ width: `${p}%`, height: 8, borderRadius: 4, backgroundColor: tone === "success" ? c.success : tone === "warning" ? c.warning : c.accent }} />
    </View>
  );
}

/** 小顆的文字鈕（清單列裡用）。 */
function Mini({ label, icon, onPress, disabled, danger }: { label: string; icon: Parameters<typeof Icon>[0]["name"]; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  const color = disabled ? c.textMuted : danger ? c.danger : c.accent;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [{ minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: color, flexDirection: "row", alignItems: "center", gap: 4, opacity: disabled ? 0.5 : 1 }, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={16} color={color} />
      <AppText variant="caption" style={{ color, fontWeight: "700" }}>{label}</AppText>
    </Pressable>
  );
}

/** 一個聲音來源（一個聲音檔／一支影片）的狀況列。 */
function SourceRow({ s, onDo }: { s: MediaTrSource; onDo: (act: "bump" | "text" | "redo" | "delete" | "start" | "stop", s: MediaTrSource) => void }) {
  const { c } = useTheme();
  const busy = s.status === "queued" || s.status === "preparing" || s.status === "working" || s.status === "paused";
  const has = s.partsDone > 0;
  return (
    <View style={{ gap: 6, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      {s.course ? <AppText variant="caption" tone="muted" numberOfLines={1}>{s.course}</AppText> : null}
      <AppText style={{ fontWeight: "700" }} numberOfLines={2}>{s.label || s.src}</AppText>
      <AppText variant="caption" tone="muted">
        {KIND[s.kind] ?? s.kind}・約 {minText(s.minutes)}・{STATUS[s.status] ?? s.status}
        {s.partsTotal ? `・${s.partsDone}／${s.partsTotal} 段` : ""}
        {s.status === "done" && s.timed === false ? "・沒有字幕時間軸（按「重做」才有 CC 字幕）" : ""}
      </AppText>
      {busy || (s.status !== "done" && has) ? <Bar pct={s.pct} tone={s.status === "paused" ? "warning" : "accent"} /> : null}
      {busy && s.stage ? <AppText variant="caption" tone="muted">{s.stage}（{Math.round(s.pct)}%）</AppText> : null}
      {s.note && s.status !== "done" ? <AppText variant="caption" style={{ color: s.status === "failed" ? c.danger : c.textMuted }}>{s.note}</AppText> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {s.status === "none" || s.status === "stopped" || s.status === "failed" ? <Mini label={s.status === "failed" ? "重試" : "開始"} icon="play-outline" onPress={() => onDo("start", s)} /> : null}
        {busy ? <Mini label="優先做" icon="arrow-up-outline" disabled={s.status === "working" || s.status === "preparing"} onPress={() => onDo("bump", s)} /> : null}
        {busy ? <Mini label="停止" icon="stop-outline" onPress={() => onDo("stop", s)} /> : null}
        <Mini label="看逐字稿" icon="document-text-outline" disabled={!has} onPress={() => onDo("text", s)} />
        {s.status === "done" ? <Mini label="重做" icon="refresh-outline" onPress={() => onDo("redo", s)} /> : null}
        {has ? <Mini label="刪除" icon="trash-outline" danger onPress={() => onDo("delete", s)} /> : null}
      </View>
    </View>
  );
}

/** 停在一半的原因與怎麼加快：付費上限用完、還是只有免費額度用完，要做的事不一樣（杜杜龍 2026-12-23 問「我沒有設定什麼五美元」）。 */
function pausedText(n: number, s: MediaTrOverview["settings"], paidUsd: number, paidToday: number): string {
  const later = "明天早上 8 點（台灣時間）會用每天的免費額度自動接著做，不會重頭來。";
  if (s.paid && paidUsd >= s.monthlyUsd - 0.01) return `Cloudflare 轉文字這個月的付費上限（${s.monthlyUsd} 美元）用完了，還有 ${n} 個沒做完。這是月租費以外另外付的錢（聽聲音打成字），和 Claude 的額度分開算。${later}想快一點做完，可以到上面的「批次設定」調高「轉文字每月最多花多少」。`;
  if (s.paid && paidToday >= s.dailyUsd - 0.01) return `Cloudflare 轉文字今天的付費上限（${s.dailyUsd} 美元）用完了，有 ${n} 個停在一半。明天早上 8 點（台灣時間）自動接著做，不會重頭來。每天的上限在上面的「批次設定」。`;
  if (s.paid) return `今天的 AI 額度用完了，有 ${n} 個停在一半。${later}`;
  return `今天分給逐字稿的免費額度用完了，有 ${n} 個停在一半。${later}想要今天就做完，可以到上面的「批次設定」打開「允許超過免費額度」。`;
}

/**
 * 設定 › 逐字稿批次（只有超級管理員，杜杜龍 2026-12-17）：把課程裡的聲音檔、影片、YouTube 整批轉成逐字稿。
 * 上面看正在執行的進度（每 3 秒自動更新）；中間選系列／中心／課程開始做，看得出哪些做完、哪些還沒；花費與速度的設定在「YouTube 取得聲音」頁（杜杜龍 2026-12-17 指定搬過去）。
 * 全部在伺服器背景執行，按了就可以離開這一頁。規則見 docs/rules/media-transcribe.md。
 */
export default function MediaTrScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const ov = useApi<MediaTrOverview>("/admin/media-tr");
  const cs = useApi<{ courses: MediaTrCourse[] }>("/admin/media-tr/courses");
  const o = ov.data;
  const activeCount = o ? o.active.length : 0;
  // 有東西在做：每 3 秒看一次；沒有：15 秒
  useEffect(() => {
    const t = setInterval(() => ov.reload(), activeCount ? 3000 : 15000);
    return () => clearInterval(t);
  }, [activeCount]); // eslint-disable-line react-hooks/exhaustive-deps
  // 課程統計跟著慢慢更新（有在做才更新）
  useEffect(() => {
    if (!activeCount) return;
    const t = setInterval(() => cs.reload(), 12000);
    return () => clearInterval(t);
  }, [activeCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const fail = (e: unknown) => setMsg({ tone: "danger", text: (e as Error).message });

  const [group, setGroup] = useState<Group>("series");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [openCourse, setOpenCourse] = useState<string | null>(null);
  const src = useApi<{ sources: MediaTrSource[] }>(openCourse ? `/admin/media-tr/courses/${openCourse}` : null);
  useEffect(() => {
    if (!openCourse || !activeCount) return;
    const t = setInterval(() => src.reload(), 5000);
    return () => clearInterval(t);
  }, [openCourse, activeCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState<MediaTrText | null>(null);
  const [rvTab, setRvTab] = useState<ReviewTab>("fixed");
  const loadText = async (id: string) => {
    const t = await api<MediaTrText>("GET", `/admin/media-tr/text?src=${encodeURIComponent(id)}`);
    setText(t);
    return t;
  };
  // 查詢每個教材的進度（杜杜龍 2026-12-17）：分類＋搜尋，一次 50 筆
  const [lg, setLg] = useState("all");
  const [lq, setLq] = useState("");
  const [lpage, setLpage] = useState(0);
  const list = useApi<MediaTrList>(`/admin/media-tr/list?group=${lg}&q=${encodeURIComponent(lq.trim())}&offset=${lpage * 50}`);
  const [listKeep, setListKeep] = useState<MediaTrList | null>(null);
  useEffect(() => {
    if (list.data) setListKeep(list.data);
  }, [list.data]);

  const rows = useMemo<Row[]>(() => {
    const list = cs.data?.courses ?? [];
    const map = new Map<string, Row>();
    const add = (key: string, scope: Group, name: string, sub: string, x: MediaTrCourse) => {
      const r = map.get(key) ?? { key, scope, name, sub, total: 0, done: 0, active: 0, failed: 0, minutes: 0, doneMinutes: 0, courses: [] };
      r.total += x.total;
      r.done += x.done;
      r.active += x.active;
      r.failed += x.failed;
      r.minutes += x.minutes;
      r.doneMinutes += x.doneMinutes;
      r.courses.push(x);
      r.courses.sort((a, b) => a.title.localeCompare(b.title, "zh-Hant", { numeric: true })); // 照名稱（含日期數字）排序，杜杜龍 2026-12-21
      map.set(key, r);
    };
    for (const x of list) {
      if (group === "series") add(x.series || "（沒有系列）", "series", x.series || "（沒有系列的課程）", "", x);
      else if (group === "center") for (const ce of x.centers.length ? x.centers : ["（沒有主辦中心）"]) add(ce, "center", ce, "", x);
      else add(x.id, "course", x.title, x.series, x);
    }
    const k = q.trim().toLowerCase();
    return [...map.values()]
      .filter((r) => !k || r.name.toLowerCase().includes(k) || r.sub.toLowerCase().includes(k) || (group !== "course" && r.courses.some((x) => x.title.toLowerCase().includes(k))))
      .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, "zh-Hant", { numeric: true }))
      .slice(0, 80);
  }, [cs.data, group, q]);

  const reloadAll = () => (ov.reload(), cs.reload(), src.reload(), list.reload());
  const run = async (fn: () => Promise<unknown>, okText?: (r: unknown) => string) => {
    setMsg(null);
    try {
      const r = await fn();
      if (okText) flashText(okText(r));
      reloadAll();
    } catch (e) {
      fail(e);
    }
  };
  const startMsg = (r: unknown) => {
    const x = r as { queued: number; already: number };
    return x.queued ? `已排進 ${x.queued} 個，在背景執行，可以離開這一頁` : "這些都已經做完或正在做了";
  };
  const real = (r: Row) => !r.key.startsWith("（");
  const start = (r: Row) => run(() => api("POST", "/admin/media-tr/start", { scope: r.scope, id: r.key }), startMsg);
  // 整組全部優先轉（杜杜龍 2026-12-21）：還沒做的排進去，並且插到最前面先做。
  const startFirst = (r: Row) => run(() => api("POST", "/admin/media-tr/start", { scope: r.scope, id: r.key, prio: true }), () => "已排到最前面，會先轉這裡的");
  const stop = (r: Row) => run(() => api("POST", "/admin/media-tr/stop", { scope: r.scope, id: r.key }), () => "已停止還沒做完的");
  const onDo = async (act: "bump" | "text" | "redo" | "delete" | "start" | "stop", s: MediaTrSource) => {
    if (act === "text") return run(async () => setRvTab((await loadText(s.src)).review?.raw ? "raw" : "fixed"));
    if (act === "bump") return run(() => api("POST", "/admin/media-tr/bump", { src: s.src }), () => "已排到最前面");
    if (act === "start") return run(() => api("POST", "/admin/media-tr/start", { scope: "src", id: s.src }), startMsg);
    if (act === "stop") return run(() => api("POST", "/admin/media-tr/stop", { scope: "src", id: s.src }), () => "已停止");
    if (act === "redo") return run(() => api("POST", "/admin/media-tr/start", { scope: "src", id: s.src, redo: true }), () => "已排進去重做（原本的文字會被新的取代）");
    if (!(await confirmDanger("永久刪除這份逐字稿？", `「${s.label || s.src}」已經轉好的文字會全部刪掉，救不回來；要再有就得重新轉一次。`, "永久刪除"))) return;
    return run(() => api("POST", "/admin/media-tr/delete", { src: s.src }), () => "已刪除");
  };

  if (!canUseSuperPage(member, "admin/media-tr")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const sitePct = o && o.site.total ? (o.site.done / o.site.total) * 100 : 0;
  const leftMin = o ? Math.max(0, o.site.minutes - o.site.doneMinutes) : 0;
  const freeMinPerDay = o ? Math.floor((o.today.freeShareCap / Math.max(1, o.today.freeCap)) * (o.today.freeCap / 46.63)) : 0;
  const paused = o?.counts.paused ?? 0;

  return (
    <Screen header={false}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text="這是做什麼的：把課程裡的聲音檔、影片、YouTube 影片，一個一個交給 AI 聽，轉成文字（逐字稿）。全部在伺服器背景做，按了「開始」就可以離開這一頁，回來再看進度。同一個聲音檔或同一支影片被好幾個章節共用時，只會轉一次。" />

      <Section title="正在執行">
        <Card>
          {!o ? (
            <AppText tone="muted">讀取中…</AppText>
          ) : (
            <View style={{ gap: space.sm }}>
              <AppText style={{ fontWeight: "700" }}>全站進度：已完成 {o.site.done}／{o.site.total} 個（{Math.round(sitePct)}%）</AppText>
              <Bar pct={sitePct} tone="success" />
              <AppText variant="caption" tone="muted">已轉 {minText(o.site.doneMinutes)}，還剩大約 {minText(leftMin)}。排隊 {o.counts.queued ?? 0}・進行中 {(o.counts.preparing ?? 0) + (o.counts.working ?? 0)}・等明天 {paused}・失敗 {o.counts.failed ?? 0}</AppText>
              {o.skippedGj ? <AppText variant="caption" tone="muted">{GJ_NO_TR}：{o.skippedGj} 支（不算在上面的進度裡）。</AppText> : null}
              <View style={{ height: 1, backgroundColor: c.border }} />
              <AppText variant="caption" tone="muted">
                今天已轉 {minText(o.today.minutes)}；免費額度已用 {Math.round((o.today.freeUsed / Math.max(1, o.today.freeCap)) * 100)}%（逐字稿最多用到 {o.settings.freeShare}%，其餘留給網站其他 AI 功能）。超過免費額度的付費：{o.settings.paid ? `今天 ${o.today.paidUsd.toFixed(2)}／${o.settings.dailyUsd} 美元、` : "已關閉；"}本月 {o.month.paidUsd.toFixed(2)}{o.settings.paid ? `／${o.settings.monthlyUsd}` : ""} 美元。
              </AppText>
              {!o.settings.running ? <NoticeBox tone="warning" text="目前是「全部暫停」，排隊的都停在原地。按下面的「繼續執行」就會接著做。" /> : null}
              {o.settings.running && paused ? <NoticeBox tone="warning" text={pausedText(paused, o.settings, o.month.paidUsd, o.today.paidUsd)} /> : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Mini label={o.settings.running ? "全部暫停" : "繼續執行"} icon={o.settings.running ? "pause-outline" : "play-outline"} onPress={() => run(() => api("PUT", "/admin/media-tr/settings", { ...o.settings, running: !o.settings.running }), () => (o.settings.running ? "已全部暫停" : "已繼續執行"))} />
                <Mini label="馬上再試" icon="refresh-outline" disabled={!paused} onPress={() => run(() => api("POST", "/admin/media-tr/resume"), () => "已叫回來再試一次")} />
              </View>
              {!paused ? <AppText variant="caption" tone="muted">「馬上再試」：有「等明天」的項目時才能按。</AppText> : null}
            </View>
          )}
        </Card>
        {o?.active.length ? (
          <Card>
            <AppText style={{ fontWeight: "700" }}>正在做與排隊中（每 3 秒自動更新）</AppText>
            {o.active.map((s) => <SourceRow key={s.src} s={s} onDo={onDo} />)}
          </Card>
        ) : o ? (
          <Card><AppText tone="muted">目前沒有正在做的。到下面「指定要轉的對象」按「開始」或「全部優先轉」。</AppText></Card>
        ) : null}
      </Section>

      <Section title="指定要轉的對象（可優先轉）">
        <SegmentTabs options={[{ key: "series", label: "系列" }, { key: "center", label: "中心" }, { key: "course", label: "課程" }]} value={group} onChange={(g) => (setGroup(g), setOpen(null), setOpenCourse(null))} />
        <Field label="搜尋" value={q} onChange={setQ} placeholder="輸入系列、中心或課程名稱" />
        {cs.loading && !cs.data ? <AppText tone="muted">讀取中…</AppText> : null}
        {cs.data && !rows.length ? <AppText tone="muted">找不到符合的。</AppText> : null}
        {rows.map((r) => {
          const allDone = r.total > 0 && r.done >= r.total;
          const left = r.total - r.done - r.active;
          const isOpen = open === r.key;
          const courseId = r.scope === "course" ? r.key : null;
          return (
            <Card key={r.key}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${r.name}，已完成 ${r.done}／${r.total}，點一下${isOpen ? "收起" : "展開"}`} onPress={() => (setOpen(isOpen ? null : r.key), setOpenCourse(isOpen ? null : courseId))} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                  <Icon name={allDone ? "checkmark-circle" : r.active ? "sync-outline" : "ellipse-outline"} size={20} color={allDone ? c.success : r.active ? c.accent : c.textMuted} />
                  <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>{r.name}</AppText>
                  <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
                </View>
                {r.sub ? <AppText variant="caption" tone="muted">{r.sub}</AppText> : null}
                <Bar pct={r.total ? (r.done / r.total) * 100 : 0} tone="success" />
                <AppText variant="caption" tone="muted">
                  {r.scope !== "course" ? `${r.courses.length} 堂課程・` : ""}已完成 {r.done}／{r.total} 個・共約 {minText(r.minutes)}
                  {r.active ? `・進行中 ${r.active}` : ""}
                  {r.failed ? `・失敗 ${r.failed}` : ""}
                </AppText>
              </Pressable>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: space.sm }}>
                <Mini label={r.done || r.active ? "補做剩下的" : "開始"} icon="play-outline" disabled={!real(r) || !r.total || left <= 0} onPress={() => start(r)} />
                <Mini label="全部優先轉" icon="flash-outline" disabled={!real(r) || !r.total || r.done >= r.total} onPress={() => startFirst(r)} />
                <Mini label="停止" icon="stop-outline" disabled={!real(r) || !r.active} onPress={() => stop(r)} />
              </View>
              {!r.total ? <AppText variant="caption" tone="muted">這裡沒有可以轉文字的聲音或影片。</AppText> : !real(r) ? <AppText variant="caption" tone="muted">這一組請改到「課程」分頁一堂一堂開始。</AppText> : allDone ? <AppText variant="caption" tone="muted">全部做完了。要重做某一個，展開後按「重做」。</AppText> : left <= 0 ? <AppText variant="caption" tone="muted">剩下的都已經在排隊或進行中。</AppText> : <AppText variant="caption" tone="muted">還沒做的 {left} 個，大約 {minText(Math.max(0, r.minutes - r.doneMinutes))}；{o ? `全部付費做 ${usdText(Math.max(0, r.minutes - r.doneMinutes) * o.usdPerMinute)}，只用免費額度大約 ${Math.max(1, Math.ceil(Math.max(0, r.minutes - r.doneMinutes) / Math.max(1, freeMinPerDay)))} 天` : ""}。</AppText>}
              {isOpen && r.scope !== "course" ? (
                <View style={{ marginTop: space.sm }}>
                  {r.courses.map((x) => (
                    <View key={x.id} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingVertical: space.sm, gap: 4 }}>
                      <Pressable accessibilityRole="button" accessibilityLabel={`${x.title}，點一下看裡面每一個`} onPress={() => setOpenCourse(openCourse === x.id ? null : x.id)} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 40 }}>
                        <Icon name={x.total && x.done >= x.total ? "checkmark-circle" : "ellipse-outline"} size={18} color={x.total && x.done >= x.total ? c.success : c.textMuted} />
                        <View style={{ flex: 1 }}>
                          <AppText numberOfLines={2}>{x.title}</AppText>
                          <AppText variant="caption" tone="muted">已完成 {x.done}／{x.total} 個・約 {minText(x.minutes)}・{x.kinds.map((k) => KIND[k] ?? k).join("、") || "沒有聲音或影片"}</AppText>
                        </View>
                        <Icon name={openCourse === x.id ? "chevron-up" : "chevron-down"} size={16} color={c.textMuted} />
                      </Pressable>
                      {openCourse === x.id ? (src.data ? src.data.sources.map((s) => <SourceRow key={s.src} s={s} onDo={onDo} />) : <AppText variant="caption" tone="muted">讀取中…</AppText>) : null}
                    </View>
                  ))}
                </View>
              ) : null}
              {isOpen && r.scope === "course" ? <View style={{ marginTop: space.sm }}>{src.data ? src.data.sources.map((s) => <SourceRow key={s.src} s={s} onDo={onDo} />) : <AppText variant="caption" tone="muted">讀取中…</AppText>}</View> : null}
            </Card>
          );
        })}
        <Card>
          <AppText style={{ fontWeight: "700" }}>全站全部開始</AppText>
          <AppText variant="caption" tone="muted">把全站還沒做的全部排進去{o ? `（還剩大約 ${minText(leftMin)}；全部付費做 ${usdText(leftMin * o.usdPerMinute)}，只用免費額度大約 ${Math.max(1, Math.ceil(leftMin / Math.max(1, freeMinPerDay)))} 天）` : ""}。YouTube 影片還要另外用到外部服務的額度，每天最多做「YouTube 聲音」分頁裡指定的支數。</AppText>
          <Button label="全站還沒做的全部開始" icon="play-outline" variant="secondary" onPress={() => run(() => api("POST", "/admin/media-tr/start", { scope: "all" }), startMsg)} />
        </Card>
      </Section>

      {o?.failed.length ? (
        <Section title={`失敗的（${o.failed.length}）`}>
          <Card>
            <AppText variant="caption" tone="muted">試了 4 次都沒成功的會放在這裡，下面寫著原因。按「重試」再做一次。</AppText>
            {o.failed.map((s) => <SourceRow key={s.src} s={s} onDo={onDo} />)}
          </Card>
        </Section>
      ) : null}

      <Section title="查詢每個教材的進度">
        <Card>
          <AppText variant="caption" tone="muted">全站每一個可以轉逐字稿的教材都列在這裡。先選分類，也可以輸入課程或章節名稱來找。「沒有字幕」＝逐字稿做完了，但是舊版做的、沒有時間軸，播放時開不了 CC 字幕，按「重做」就會有。</AppText>
          <SegmentTabs
            options={LIST_GROUPS.map((g) => ({ key: g.key, label: `${g.label}${listKeep ? ` ${listKeep.counts[g.key] ?? 0}` : ""}` }))}
            value={lg}
            onChange={(g) => (setLg(g), setLpage(0))}
          />
          <Field label="搜尋" value={lq} onChange={(v) => (setLq(v), setLpage(0))} placeholder="輸入課程或章節名稱" />
          {!listKeep ? <AppText tone="muted">讀取中…</AppText> : null}
          {listKeep && !listKeep.items.length ? <AppText tone="muted">這個分類目前沒有教材。</AppText> : null}
          {listKeep?.items.map((s) => <SourceRow key={s.src} s={s} onDo={onDo} />)}
          {listKeep && listKeep.total > 50 ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: space.sm }}>
              <Mini label="上一頁" icon="chevron-back-outline" disabled={lpage === 0} onPress={() => setLpage(lpage - 1)} />
              <AppText variant="caption" tone="muted">第 {lpage * 50 + 1}～{Math.min(listKeep.total, lpage * 50 + 50)} 筆，共 {listKeep.total} 筆</AppText>
              <Mini label="下一頁" icon="chevron-forward-outline" disabled={(lpage + 1) * 50 >= listKeep.total} onPress={() => setLpage(lpage + 1)} />
            </View>
          ) : null}
        </Card>
      </Section>


      {text ? (
        <BottomSheet onClose={() => setText(null)}>
          <View style={{ gap: space.sm, paddingBottom: space.sm }}>
            <AppText style={{ fontWeight: "700" }} numberOfLines={2}>{text.label}</AppText>
            <AppText variant="caption" tone="muted">{STATUS[text.status] ?? text.status}・已轉 {text.partsDone}／{text.partsTotal} 段（一段一分鐘，左邊是時間）</AppText>
            <ReviewPanel text={text} tab={rvTab} onTab={setRvTab} onReload={async () => void (await loadText(text.src))} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Mini label="複製全部文字" icon="copy-outline" onPress={() => void navigator.clipboard?.writeText(text.parts.map((p) => `[${clock(p.m)}] ${p.text}`).join("\n")).then(() => flashText("已複製"), () => flashText("這個瀏覽器不能複製，請長按選取"))} />
            </View>
          </View>
          <SheetScroll gap={space.sm}>
            {rvTab === "diff" ? <ReviewDiff text={text} /> : text.parts.map((p) => (
              <View key={p.m} style={{ flexDirection: "row", gap: space.sm }}>
                <AppText variant="caption" tone="muted" style={{ width: 64 }}>{clock(p.m)}</AppText>
                <AppText style={{ flex: 1 }} selectable>{p.text}</AppText>
              </View>
            ))}
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </Screen>
  );
}
