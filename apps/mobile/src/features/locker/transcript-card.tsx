import { Fragment, createElement, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { activeAt, seekSegments, type SeekCue, type SeekSeg } from "./transcript-seek";
import { usePlayer } from "@/features/player/use-player";
import { reloadCaptions } from "@/features/player/captions";
import { api, GUARD_WAIT_TEXT, type LockerTranscript, type TranscribeQuota, type TrTerm } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { usePoll } from "@/lib/poll";
import { shareText } from "@/lib/share";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/theme";
import { AppText, Button, Card, Check, Field, Icon, NoticeBox, ShareIcon } from "@/ui";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { flashText } from "@/ui/flash-notice";

/** 幾分鐘的寫法：整數不帶小數，其餘留一位。 */
const minText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** 上傳者看的「今天還能轉幾分鐘」。 */
export function quotaText(q: TranscribeQuota | undefined): string {
  if (!q) return "";
  if (q.unlimited) return "你的逐字稿分鐘數：不限量";
  if (q.unsure && q.used >= q.limit) return "會員中心暫時沒有回應，查不到你的逐字稿分鐘數，請稍後再打開這一頁";
  if (q.limit <= 0) return "你的獎銜目前還不能使用 AI 逐字稿（15% 以上才有）";
  return `今天可以轉 ${minText(q.limit)} 分鐘，已經用了 ${minText(q.used)} 分鐘（每天 0 點重新計算）`;
}

/** 伺服器回報的「自動取得聲音」進度（有 error＝已經停下來了）。 */
type FetchProgress = { pct: number; stage: string; error?: string };
type TrReply = { transcript: LockerTranscript | null; transcribeQuota: TranscribeQuota; fetchProgress?: FetchProgress | null };

/** 進度條＋百分比（杜杜龍 2026-12-17「可否顯示 % 進度條」）。 */
function PctBar({ pct, label }: { pct: number; label: string }) {
  const { c } = useTheme();
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm }}>
        <AppText style={{ flex: 1, fontWeight: "700" }}>{label}</AppText>
        <AppText style={{ fontWeight: "700" }}>{p}%</AppText>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: c.border, overflow: "hidden" }}>
        <View style={{ height: 10, borderRadius: 5, width: `${p}%`, backgroundColor: c.accent }} />
      </View>
    </View>
  );
}

/** 把逐字稿存成文字檔（網頁直接下載；手機 App 沒有下載，改叫出分享選單）。 */
export async function saveText(name: string, text: string, /** 檔名結尾（連結、純文字存成文字檔時給空字串）。 */ suffix = "-逐字稿") {
  if (Platform.OS !== "web" || typeof document === "undefined") return void (await shareText(name, text));
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/\.[a-z0-9]{2,5}$/i, "")}${suffix}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** 摘要與逐字稿內文的行高＝字體大小的 1.1 倍（杜杜龍 2026-12-17「行高改 1.1」；內文字 16 → 18）。 */
export const TEXT_TIGHT = 18;

/** 網頁用的一般區塊（不是彈性排版）：裡面才能讓按鈕靠右浮著、文字繞著排。 */
const WebBlock = ({ children }: { children?: ReactNode }) => createElement("div", { style: { display: "block" } }, children);

/** 修改逐字稿某一個段落的面板（上一頁、取消時有沒存的內容會先詢問，EditSheet 內建）。清空再儲存＝刪掉這一段。 */
export function ParaSheet({ initial, onClose, onSave, title = "修改這一段", label = "這一段的文字", hint = "只改文字，不會重新辨識、不扣分鐘。整段清空再儲存＝刪掉這一段。影片上的 CC 字幕會同步換成改過的文字。", done = "已修改這一段" }: { initial: string; onClose: () => void; onSave: (v: string) => Promise<unknown>; title?: string; label?: string; hint?: string; done?: string }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(v.trim());
      if (done) flashText(done);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => void save()} dirty={v.trim() !== initial.trim()} busy={busy} error={error}>
      <Field label={label} value={v} onChange={setV} multiline hint={hint} />
    </EditSheet>
  );
}

/**
 * 改完之後，等 AI 在背景比對完，告訴杜杜龍「哪些詞已經加進詞庫」（杜杜龍 2026-12-18：改過的錯字自動納入詞庫）。
 * 最多等 15 秒；沒有找到詞就不打擾。
 */
async function reportLearned(editId: string) {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const r = await api<{ ai: string; added: TrTerm[]; mine?: boolean }>("GET", `/locker/tr-edits/${encodeURIComponent(editId)}`).catch(() => null);
    if (!r) return;
    if (r.ai === "done" || r.ai === "fail") {
      if (r.added.length) flashText(`${r.mine ? "已加入你的關鍵字庫" : "已加入詞庫"}：${r.added.map((t) => `${t.wrong}→${t.right}`).join("、")}`);
      return;
    }
  }
}

/**
 * 檢視模式的逐字稿內文（杜杜龍 2026-12-18）：
 * ①正在講的那一句醒目顯示（淡綠底＋粗體，跟著播放時間走）；②手指點哪一句，那一句閃一下深綠底白字再跳過去。
 * 播放位置一秒變好幾次，所以只有「換到下一句」時才重畫文字（ParasView 用 memo 包起來）。
 */
const ParasView = memo(function ParasView({ paras, nowAt, tapAt, onTap, block }: { paras: SeekSeg[][]; nowAt: number | null; tapAt: number | null; onTap?: (sec: number) => void; block: boolean }) {
  const { c } = useTheme();
  return (
    <>
      {paras.map((segs, i) => (
        <AppText key={i} selectable style={[{ lineHeight: TEXT_TIGHT }, block ? ({ display: "block", marginTop: i ? space.xl : 0 } as object) : { marginTop: i ? space.md : 0 }]}>
          {segs.map((g, k) => {
            if (g.at == null || !onTap) return g.text;
            const tapped = tapAt === g.at;
            const live = !tapped && nowAt === g.at;
            return (
              <Text key={k} onPress={() => onTap(g.at!)} style={[Platform.OS === "web" ? ({ cursor: "pointer", transitionProperty: "background-color, color", transitionDuration: "180ms", borderRadius: 4 } as object) : null, tapped ? { backgroundColor: c.accent, color: "#FFFFFF" } : live ? { backgroundColor: c.accentSoft, fontWeight: "700" } : null]}>
                {g.text}
              </Text>
            );
          })}
        </AppText>
      ))}
    </>
  );
});

function SeekParas({ paras, trackKey, onSeek, block }: { paras: SeekSeg[][]; /** 這個檔案在播放器裡的編號：正在播的是它，才標出講到哪一句。 */ trackKey?: string; onSeek?: (sec: number) => void; block: boolean }) {
  const s = usePlayer();
  const here = !!trackKey && s.track?.key === trackKey;
  const marks = useMemo(() => [...new Set(paras.flatMap((p) => p.map((g) => g.at)).filter((x): x is number => x != null))].sort((a, b) => a - b), [paras]);
  const nowAt = here ? activeAt(marks, s.position) : null;
  const [tapAt, setTapAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const seekRef = useRef(onSeek);
  seekRef.current = onSeek;
  const onTap = useMemo(
    () =>
      onSeek
        ? (sec: number) => {
            // 正在反白選字（要複製）就不跳
            if (Platform.OS === "web" && typeof window !== "undefined" && String(window.getSelection?.() ?? "")) return;
            setTapAt(sec);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setTapAt(null), 700);
            seekRef.current?.(sec);
          }
        : undefined,
    [!!onSeek], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return <ParasView paras={paras} nowAt={nowAt} tapAt={tapAt} onTap={onTap} block={block} />;
}

/**
 * 檔案頁的「AI 逐字稿」卡（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md「AI 逐字稿」）：
 * 上傳者本人：勾選啟用（按了就生效、不再確認）＋今天的分鐘數＋轉換進度（轉換中每 15 秒自動更新，沒在看就停）。不能用時勾選照樣顯示、灰色並說明原因。
 * 所有看得到檔案的人：打開且有文字時，直接顯示全文，右上角圖示可下載文字檔、分享（系統分享選單，可傳到手機其他 App）。
 */
export function TranscriptCard({ itemId, name, isUploader, transcript, quota, durationSec, fromAudio, editable, manage = "auto", captionsPath, onSeek, trackKey }: { /** 這個檔案在播放器裡的編號（正在講的那一句醒目顯示用）。 */ trackKey?: string; /** 檢視模式點文字跳到那一句的時間（杜杜龍 2026-12-17）：captionsPath＝這個檔案的字幕網址（每一句的秒數），onSeek＝跳到第幾秒。 */ captionsPath?: string | null; onSeek?: (sec: number) => void; /** 管理區塊（啟用、取得聲音、進度）什麼時候顯示（杜杜龍 2026-12-17）：auto＝上傳者還沒設定完成時才顯示，啟用並轉好之後自動隱藏；only＝只顯示管理區塊、不顯示文字（編輯模式 › 設定 › AI 逐字稿）。 */ manage?: "auto" | "only"; /** 編輯模式（杜杜龍 2026-12-17）：每個段落可以直接點擊修改（只有上傳者）。 */ editable?: boolean; itemId: string; name: string; isUploader: boolean; transcript: LockerTranscript | null; quota?: TranscribeQuota; durationSec: number; /** YouTube 影片：影片檔不在我們的系統，聲音由伺服器自動取得（杜杜龍 2026-12-17）。 */ fromAudio?: boolean }) {
  const [tr, setTr] = useState(transcript);
  const [q, setQ] = useState(quota);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { config } = useUiConfig();
  const { c } = useTheme();
  useEffect(() => setTr(transcript), [transcript]);
  useEffect(() => setQ(quota), [quota]);
  const running = !!tr && tr.enabled && (tr.status === "queued" || tr.status === "working");
  const path = `/locker/items/${encodeURIComponent(itemId)}/transcript`;
  const [fp, setFp] = useState<FetchProgress | null>(null);
  const fetching = !!fp && !fp.error;
  const take = (r: TrReply) => (setTr(r.transcript), setQ(r.transcribeQuota), setFp(r.fetchProgress ?? null));
  // YouTube 影片：進這一頁先問一次，背景還在取得聲音的話接著顯示進度條（杜杜龍 2026-12-17：按完可以離開，回來看得到）。
  useEffect(() => {
    if (!isUploader || !fromAudio) return;
    api<TrReply>("GET", path).then(take).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUploader, fromAudio, path]);
  // 取得聲音中、轉換中每 15 秒問一次進度（只有上傳者；杜杜龍 2026-12-24 全站自動更新至少隔 15 秒）。
  usePoll(() => void api<TrReply>("GET", path).then(take).catch(() => undefined), !!isUploader && (running || fetching));
  const toggle = async (on: boolean, redo = false) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ transcript: LockerTranscript | null; transcribeQuota: TranscribeQuota }>("POST", path, { on, durationSec: durationSec || 0, ...(redo ? { redo: true } : {}) });
      setTr(r.transcript);
      setQ(r.transcribeQuota);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const [up, setUp] = useState(false);
  // YouTube 影片：請伺服器在背景自動取得聲音（杜杜龍 2026-12-17）。按完馬上回來，之後全部在背景做，可以離開這一頁。
  const fromYoutube = async () => {
    setErr(null);
    setUp(true);
    try {
      take(await api<TrReply>("POST", `${path}/fetch`, {}));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setUp(false);
    }
  };
  // 編輯模式：點哪一段就改哪一段（n＝伺服器的第幾段、j＝這一段裡的第幾個小段落）。
  const [edit, setEdit] = useState<{ n: number; j: number } | null>(null);
  const canEditText = !!editable && isUploader && !!tr?.parts?.length;
  const paras = (s: string) => s.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const blocks = canEditText ? tr!.parts!.flatMap((p) => paras(p.text).map((para, j) => ({ n: p.n, j, para }))) : [];
  const savePara = async (v: string) => {
    const p = tr?.parts?.find((x) => x.n === edit?.n);
    if (!p || !edit) return;
    const list = paras(p.text);
    const para = list[edit.j] ?? "";
    list[edit.j] = v;
    // 同時有人改同一份逐字稿（杜杜龍 2026-12-20）：附上打開時看到的內容，伺服器會合併；同一小段被別人改了就擋下、載入最新內容。
    let r: { transcript: LockerTranscript | null; editId?: string };
    try {
      r = await api("POST", `${path}/part`, { part: p.n, text: list.filter(Boolean).join("\n"), base: p.text, j: edit.j, para, value: v });
    } catch (e) {
      if ((e as { code?: string }).code === "changed") {
        setEdit(null);
        flashText((e as Error).message);
        api<TrReply>("GET", path).then(take).catch(() => undefined);
        return;
      }
      throw e;
    }
    setTr(r.transcript);
    if (r.editId) void reportLearned(r.editId);
  };
  // 幫忙改錯字（杜杜龍 2026-12-18）：登入會員在檢視模式按右上角的筆，點有錯字的那一段改好送出。
  // 超級管理員、上傳者本人＝直接更新；其他會員＝只是建議，AI 先分析、杜杜龍審核通過才更新（不會馬上生效）。
  const { member } = useSession();
  const boss = canUseSuperPage(member, "admin/tr-edits");
  const [fixing, setFixing] = useState(false);
  const [fix, setFix] = useState<{ n: number; para: string } | null>(null);
  const fixBlocks = fixing && tr?.parts ? tr.parts.flatMap((p) => paras(p.text).map((para, j) => ({ n: p.n, j, para }))) : [];
  const sendFix = async (v: string) => {
    if (!fix) return;
    const r = await api<{ applied: boolean; editId?: string; transcript?: LockerTranscript | null }>("POST", `${path}/suggest`, { part: fix.n, before: fix.para, after: v });
    if (r.applied) {
      if (r.transcript) setTr(r.transcript);
      flashText("已修改這一段");
      if (r.editId) void reportLearned(r.editId);
    } else flashText("已送出，審核通過後才會更新");
  };
  const ytOff = !config.app.ytAudio.enabled;
  const text = tr?.enabled || isUploader ? (tr?.text ?? "") : "";
  // 看的人：沒打開、或還沒有任何文字＝整張卡不顯示。
  const done = tr?.status === "done";
  const noQuota = !!q && !q.unlimited && q.limit <= 0;
  // YouTube 影片還沒有逐字稿時，勾選不能按（要先按「自動取得聲音」）。
  const canTurnOn = fromAudio ? !!tr : !noQuota || done || !!tr?.enabled;
  const held = !!tr?.held && !!tr.enabled && !done; // 用量保全暫停中（杜杜龍 2026-12-24）：不是失敗，恢復後自動接著轉
  const trPct = tr && running && !held && !fetching && tr.partsTotal ? (tr.partsDone / tr.partsTotal) * 100 : null;
  const progress = held && !fetching ? `${GUARD_WAIT_TEXT}。已經轉好的都留著，恢復後會自動接著轉。` : fetching || trPct != null ? "" : tr && tr.enabled && !done ? (tr.status === "paused" || tr.status === "failed" ? tr.note : `AI 正在轉換中${tr.partsTotal ? `（${tr.partsDone}／${tr.partsTotal} 分鐘）` : tr.partsDone ? `（已完成 ${tr.partsDone} 分鐘）` : ""}，可以先離開，轉好會留在這裡`) : "";
  const showCtl = isUploader && (manage === "only" || !(tr?.enabled && done));
  const floatTools = Platform.OS === "web" && !canEditText;
  // 檢視模式：點文字跳到那一句的時間（杜杜龍 2026-12-17）。每一句的秒數來自字幕（和 CC 字幕同一份），抓不到就只是一般文字。
  const [cues, setCues] = useState<SeekCue[]>([]);
  const wantCues = !!captionsPath && !!onSeek && !canEditText && !!text;
  useEffect(() => {
    if (!wantCues) return;
    let alive = true;
    api<{ cues?: SeekCue[] }>("GET", captionsPath!).then((r) => alive && setCues(r.cues ?? [])).catch(() => undefined);
    return () => { alive = false; };
  }, [wantCues, captionsPath, text]);
  // 逐字稿文字一改（修改、刪段、別人改過重新載入），播放器上的 CC 字幕也馬上重讀，不必重新整理頁面（杜杜龍 2026-12-20）。
  const firstText = useRef(true);
  useEffect(() => {
    if (firstText.current) {
      firstText.current = false;
      return;
    }
    reloadCaptions(trackKey);
  }, [text, trackKey]);
  const seekParas = useMemo(() => seekSegments(text, wantCues ? cues : []), [text, cues, wantCues]);
  // 不是上傳者、也沒有可以看的逐字稿：不顯示。放在所有 hook 之後（hook 不可以排在提早 return 後面，杜杜龍 2026-12-21）。
  if (!isUploader && !(tr?.enabled && text)) return null;
  const Wrap = floatTools ? WebBlock : Fragment;
  return (
    <Card>
      {/* 「AI 逐字稿」小標只在上傳者的管理卡顯示；一般瀏覽不顯示（杜杜龍 2026-12-17），第一行文字和摘要分頁同一個位置。 */}
      {showCtl ? <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>AI 逐字稿</AppText> : null}
      {showCtl ? (
        <>
          <Check label="啟用 AI 逐字稿（把聲音轉成文字，顯示在這一頁）" value={!!tr?.enabled} disabled={busy || !canTurnOn} onChange={(v) => void toggle(v)} />
          <AppText variant="caption" tone="muted">{quotaText(q)}</AppText>
          {tr?.status === "failed" && tr.enabled && !fromAudio ? <Button variant="secondary" label="再試一次" icon="refresh-outline" disabled={busy} onPress={() => void toggle(true)} fullWidth /> : null}
          {/* 重新辨識（杜杜龍 2026-12-17）：已經轉好的整份重做——舊的逐字稿沒有時間軸就沒有 CC 字幕，重做後才有；YouTube 用下面的「再轉一次」。 */}
          {done && !fromAudio ? (
            <>
              <Button variant="secondary" label="重新辨識（更新 CC 字幕）" icon="refresh-outline" disabled={busy || noQuota} onPress={() => void toggle(true, true)} fullWidth />
              <AppText variant="caption" tone="muted">會整份重新轉一次（會用到今天的分鐘數）。之前轉的逐字稿沒有時間軸、CC 按鈕是灰色的，重新辨識後就有字幕。</AppText>
            </>
          ) : null}
          {fromAudio ? (
            <>
              <Button label={tr ? "自動取得聲音，再轉一次" : "自動取得聲音，轉成逐字稿"} icon="cloud-download-outline" disabled={ytOff || noQuota || up || running || fetching} onPress={() => void fromYoutube()} fullWidth />
              <AppText variant="caption" tone="muted">{ytOff ? "自動取得聲音目前關閉中（由杜杜龍在後台開關）。" : "按下去會由系統去拿這支 YouTube 影片的聲音來轉文字。聲音檔會保存下來，之後不用再重新取得。"}</AppText>
            </>
          ) : null}
          {fetching ? (
            <>
              <PctBar pct={fp!.pct} label={fp!.stage === GUARD_WAIT_TEXT ? GUARD_WAIT_TEXT : `正在取得聲音：${fp!.stage}`} />
              <AppText variant="caption" tone="muted">全部在背景進行，可以先離開這一頁，做好會留在這裡。</AppText>
            </>
          ) : null}
          {fp?.error && !running ? <NoticeBox tone="danger" text={fp.error} /> : null}
          {trPct != null ? (
            <>
              <PctBar pct={trPct} label={`AI 正在轉成文字（${tr!.partsDone}／${tr!.partsTotal} 分鐘）`} />
              <AppText variant="caption" tone="muted">可以先離開，轉好會留在這裡。</AppText>
            </>
          ) : null}
        </>
      ) : null}
      {err ? <NoticeBox tone="danger" text={err} /> : null}
      {progress ? <NoticeBox tone={tr?.status === "failed" ? "danger" : tr?.status === "paused" ? "warning" : undefined} text={progress} /> : null}
      {text && manage !== "only" ? (
        <>
          {tr?.enabled ? null : <AppText variant="caption" tone="muted">目前沒有啟用，別人看不到；只有你看得到下面已經轉好的文字。</AppText>}
          {/* 杜杜龍 2026-12-17：下載、分享改成右上角兩個線條圖示（不要中文字的大按鈕）；文字直接全部顯示、沒有展開收起；
              同一段裡行距緊、段與段之間留大空隙才看得出分段。 */}
          {/* 網頁：下載、分享兩顆鈕靠右上角「浮」著，文字從第一行開始繞著它排（第一行位置和摘要分頁一樣，不被按鈕往下擠）。 */}
          <Wrap>
          <View style={[{ flexDirection: "row", justifyContent: "flex-end", gap: space.xs }, floatTools ? ({ float: "right", position: "relative", zIndex: 1, marginTop: -10, marginRight: -8, marginLeft: space.sm } as object) : { marginVertical: -space.xs }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="下載逐字稿文字檔" hitSlop={6} onPress={() => void saveText(name, text)} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
              <Icon name="download-outline" size={26} color={c.accent} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="分享逐字稿" hitSlop={6} onPress={() => void shareText(name, `${name} 逐字稿\n\n${text}`).then((r) => r === "copied" && flashText("已複製逐字稿"))} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
              <ShareIcon size={26} color={c.accent} />
            </Pressable>
            {/* 幫忙改錯字：沒登入照樣顯示、灰色，按了說明原因（不能用的功能保持顯示）。 */}
            {canEditText ? null : (
              <Pressable accessibilityRole="button" accessibilityLabel={fixing ? "結束改錯字" : "幫忙改錯字"} hitSlop={6} onPress={() => (member ? setFixing((x) => !x) : flashText("登入後才能幫忙改錯字"))} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: fixing ? c.accentSoft : "transparent", opacity: pressed ? 0.5 : 1 })}>
                <Icon name={fixing ? "checkmark-outline" : "create-outline"} size={26} color={member ? c.accent : c.textMuted} />
              </Pressable>
            )}
          </View>
          {canEditText ? (
            <>
              <AppText variant="caption" tone="muted">點任何一段就可以直接修改那一段的文字。</AppText>
              <View style={{ gap: space.md }}>
                {blocks.map((b) => (
                  <Pressable key={`${b.n}-${b.j}`} accessibilityRole="button" accessibilityLabel="修改這一段" onPress={() => setEdit({ n: b.n, j: b.j })} style={({ pressed }) => ({ flexDirection: "row", alignItems: "flex-start", gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                    <AppText style={{ flex: 1, lineHeight: TEXT_TIGHT }}>{b.para}</AppText>
                    <Icon name="create-outline" size={20} color={c.accent} />
                  </Pressable>
                ))}
              </View>
            </>
          ) : fixing ? (
            <>
              <AppText variant="caption" tone="muted">{boss || isUploader ? "點有錯字的那一段，改好儲存就會更新。" : "點有錯字的那一段，改好送出。送出後不會馬上更新，審核通過才會換上去。"}</AppText>
              <View style={{ gap: space.md }}>
                {fixBlocks.map((b) => (
                  <Pressable key={`${b.n}-${b.j}`} accessibilityRole="button" accessibilityLabel="改這一段的錯字" onPress={() => setFix({ n: b.n, para: b.para })} style={({ pressed }) => ({ flexDirection: "row", alignItems: "flex-start", gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                    <AppText style={{ flex: 1, lineHeight: TEXT_TIGHT }}>{b.para}</AppText>
                    <Icon name="create-outline" size={20} color={c.accent} />
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <SeekParas paras={seekParas} trackKey={trackKey} onSeek={onSeek} block={floatTools} />
          )}
          </Wrap>
          {fix ? <ParaSheet initial={fix.para} onClose={() => setFix(null)} onSave={sendFix} title="幫忙改錯字" done="" hint={boss || isUploader ? "只改錯字，儲存後直接更新。" : "只改錯字就好。送出後不會馬上更新：AI 會先分析，審核通過才會換上去。"} /> : null}
          {edit ? <ParaSheet initial={blocks.find((b) => b.n === edit.n && b.j === edit.j)?.para ?? ""} onClose={() => setEdit(null)} onSave={savePara} /> : null}
        </>
      ) : null}
    </Card>
  );
}
