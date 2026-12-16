import { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, DEFAULT_MEDIA_TR, type MediaTrCourse, type MediaTrOverview, type MediaTrSettings, type MediaTrSource, type MediaTrText } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, Field, Icon, NoticeBox, Screen, Section, SegmentTabs, SettingsFooter } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

type Group = "series" | "center" | "course";
type Row = { key: string; scope: Group; name: string; sub: string; total: number; done: number; active: number; failed: number; minutes: number; doneMinutes: number; courses: MediaTrCourse[] };

const STATUS: Record<string, string> = { none: "還沒做", queued: "排隊中", preparing: "準備聲音", working: "轉文字中", done: "已完成", paused: "額度用完，等明天", failed: "失敗", stopped: "已停止" };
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

/** 一列「說明在左、數字在右」的整數欄。 */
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
      <AppText style={{ fontWeight: "700" }} numberOfLines={2}>{s.label || s.src}</AppText>
      <AppText variant="caption" tone="muted">
        {KIND[s.kind] ?? s.kind}・約 {minText(s.minutes)}・{STATUS[s.status] ?? s.status}
        {s.partsTotal ? `・${s.partsDone}／${s.partsTotal} 段` : ""}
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

/**
 * 設定 › 逐字稿批次（只有超級管理員，杜杜龍 2026-12-17）：把課程裡的聲音檔、影片、YouTube 整批轉成逐字稿。
 * 上面看正在執行的進度（每 3 秒自動更新）；中間選系列／中心／課程開始做，看得出哪些做完、哪些還沒；下面是花費與速度的設定（整頁一個儲存鈕）。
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

  const saved = o?.settings ?? DEFAULT_MEDIA_TR;
  const [v, setV] = useState<MediaTrSettings>(saved);
  useEffect(() => setV(saved), [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const set = (p: Partial<MediaTrSettings>) => setV((x) => ({ ...x, ...p }));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const fail = (e: unknown) => setMsg({ tone: "danger", text: (e as Error).message });
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/media-tr/settings", v);
      ov.reload();
      setMsg({ tone: "success", text: "已儲存，馬上照新設定。" });
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setV(saved);
  useUnsavedPrompt({ dirty, save, discard });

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
      .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, "zh-Hant"))
      .slice(0, 80);
  }, [cs.data, group, q]);

  const reloadAll = () => (ov.reload(), cs.reload(), src.reload());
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
  const stop = (r: Row) => run(() => api("POST", "/admin/media-tr/stop", { scope: r.scope, id: r.key }), () => "已停止還沒做完的");
  const onDo = async (act: "bump" | "text" | "redo" | "delete" | "start" | "stop", s: MediaTrSource) => {
    if (act === "text") return run(async () => setText(await api<MediaTrText>("GET", `/admin/media-tr/text?src=${encodeURIComponent(s.src)}`)));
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
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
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
              <View style={{ height: 1, backgroundColor: c.border }} />
              <AppText variant="caption" tone="muted">
                今天已轉 {minText(o.today.minutes)}；免費額度已用 {Math.round((o.today.freeUsed / Math.max(1, o.today.freeCap)) * 100)}%（逐字稿最多用到 {o.settings.freeShare}%，其餘留給網站其他 AI 功能）。本月付費 {o.month.paidUsd.toFixed(2)} 美元。
              </AppText>
              {!o.settings.running ? <NoticeBox tone="warning" text="目前是「全部暫停」，排隊的都停在原地。按下面的「繼續執行」就會接著做。" /> : null}
              {o.settings.running && paused ? <NoticeBox tone="warning" text={`今天分給逐字稿的免費額度用完了，有 ${paused} 個停在一半，明天早上 8 點（台灣時間）額度恢復後會自動接著做，不會重頭來。想要今天就做完，可以到下面「設定」打開「允許超過免費額度」。`} /> : null}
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
          <Card><AppText tone="muted">目前沒有正在做的。到下面「選擇要做的對象」按「開始」。</AppText></Card>
        ) : null}
      </Section>

      {o?.failed.length ? (
        <Section title={`失敗的（${o.failed.length}）`}>
          <Card>
            <AppText variant="caption" tone="muted">試了 4 次都沒成功的會放在這裡，下面寫著原因。按「重試」再做一次。</AppText>
            {o.failed.map((s) => <SourceRow key={s.src} s={s} onDo={onDo} />)}
          </Card>
        </Section>
      ) : null}

      <Section title="選擇要做的對象">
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
          <AppText variant="caption" tone="muted">把全站還沒做的全部排進去{o ? `（還剩大約 ${minText(leftMin)}；全部付費做 ${usdText(leftMin * o.usdPerMinute)}，只用免費額度大約 ${Math.max(1, Math.ceil(leftMin / Math.max(1, freeMinPerDay)))} 天）` : ""}。YouTube 影片還要另外用到外部服務的額度，每天最多做「設定」裡指定的支數。</AppText>
          <Button label="全站還沒做的全部開始" icon="play-outline" variant="secondary" onPress={() => run(() => api("POST", "/admin/media-tr/start", { scope: "all" }), startMsg)} />
        </Card>
      </Section>

      <Section title="設定">
        <Card>
          <View style={{ gap: space.md }}>
            <NoticeBox text={`費用怎麼算：轉文字用的是 Cloudflare 的 AI（Whisper）。網站每天有一份免費額度，分給逐字稿的部分一天大約可以轉 ${freeMinPerDay} 分鐘的聲音，不用錢。超過的部分每分鐘大約 ${o ? (o.usdPerMinute * 32).toFixed(3) : "0.016"} 元台幣（1 小時約 1 元），要不要付由下面的開關決定。`} />
            <Check label="允許超過免費額度（會收費）" value={v.paid} onChange={(paid) => set({ paid })} />
            <AppText variant="caption" tone="muted">關著（預設）：每天只用免費額度，用完就停，隔天自動接著做，完全不花錢，但比較慢。打開：免費的用完後繼續做，費用算在 Cloudflare 帳單，最多花到下面的每月上限就停。</AppText>
            <NumRow title="每月最多花多少" hint="打開「允許超過免費額度」才有用。這個月付費累計到這個金額就自動停，下個月再繼續。5 美元大約可以轉 160 小時。" unit="美元" value={v.monthlyUsd} max={500} onChange={(monthlyUsd) => set({ monthlyUsd })} />
            <NumRow title="免費額度最多用幾成" hint="每天的免費額度是全站 AI 功能共用的（儲存櫃逐字稿、AI 摘要…）。設 70＝逐字稿批次最多用掉 70%，剩下 30% 留給其他功能。可以填 10～100。" unit="%" value={v.freeShare} max={100} onChange={(freeShare) => set({ freeShare })} />
            <NumRow title="YouTube 每天最多幾支" hint={`YouTube 影片要先請外部服務（RapidAPI）取得聲音，它每個月的免費點數有限（越長的影片扣越多點）。這裡限制一天最多取幾支，0＝不限。${o ? `今天已取 ${o.yt.usedToday} 支；${o.yt.keySet ? "金鑰已設定" : "金鑰還沒設定，YouTube 影片會做不了"}。` : ""}`} unit="支" value={v.ytPerDay} max={500} onChange={(ytPerDay) => set({ ytPerDay })} />
            <NumRow title="同時轉幾段" hint="聲音會切成一分鐘一段，同時送幾段給 AI。數字大比較快；如果常常失敗就調小。可以填 1～6，建議 3。" unit="段" value={v.parallel} max={6} onChange={(parallel) => set({ parallel })} />
            <Field label="常出現的專有名詞" value={v.glossary} onChange={(glossary) => set({ glossary })} multiline hint="用頓號分開。AI 聽到發音相近的字時會優先寫成這些詞（例如把「安利」寫成「安麗」）。最多 300 字。" />
            {o && !o.mux.apiSet ? <NoticeBox tone="warning" text="影片服務（Mux）的金鑰沒有設定，放在 Mux 的影片會做不了；聲音檔與 YouTube 不受影響。" /> : null}
          </View>
        </Card>
      </Section>

      {text ? (
        <BottomSheet onClose={() => setText(null)}>
          <View style={{ gap: space.sm, paddingBottom: space.sm }}>
            <AppText style={{ fontWeight: "700" }} numberOfLines={2}>{text.label}</AppText>
            <AppText variant="caption" tone="muted">{STATUS[text.status] ?? text.status}・已轉 {text.partsDone}／{text.partsTotal} 段（一段一分鐘，左邊是時間）</AppText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Mini label="複製全部文字" icon="copy-outline" onPress={() => void navigator.clipboard?.writeText(text.parts.map((p) => `[${clock(p.m)}] ${p.text}`).join("\n")).then(() => flashText("已複製"), () => flashText("這個瀏覽器不能複製，請長按選取"))} />
            </View>
          </View>
          <SheetScroll gap={space.sm}>
            {text.parts.map((p) => (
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
