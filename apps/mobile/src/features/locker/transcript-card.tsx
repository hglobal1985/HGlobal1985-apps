import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { api, type LockerTranscript, type TranscribeQuota } from "@/api/client";
import { useBusyLeavePrompt } from "@/lib/busy-leave";
import { useUiConfig } from "@/state/ui-config";
import { LoadingLadybug } from "@/ui/loading-ladybug";
import { shareText } from "@/lib/share";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Check, NoticeBox } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/** 幾分鐘的寫法：整數不帶小數，其餘留一位。 */
const minText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** 上傳者看的「今天還能轉幾分鐘」。 */
export function quotaText(q: TranscribeQuota | undefined): string {
  if (!q) return "";
  if (q.unlimited) return "你的逐字稿分鐘數：不限量";
  if (q.limit <= 0) return "你的獎銜目前還不能使用 AI 逐字稿（15% 以上才有）";
  return `今天可以轉 ${minText(q.limit)} 分鐘，已經用了 ${minText(q.used)} 分鐘（每天 0 點重新計算）`;
}

/** 把逐字稿存成文字檔（網頁直接下載；手機 App 沒有下載，改叫出分享選單）。 */
async function saveText(name: string, text: string) {
  if (Platform.OS !== "web" || typeof document === "undefined") return void (await shareText(name, text));
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/\.[a-z0-9]{2,5}$/i, "")}-逐字稿.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * 檔案頁的「AI 逐字稿」卡（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md「AI 逐字稿」）：
 * 上傳者本人：勾選啟用（按了就生效、不再確認）＋今天的分鐘數＋轉換進度（轉換中每 8 秒自動更新）。不能用時勾選照樣顯示、灰色並說明原因。
 * 所有看得到檔案的人：打開且有文字時，可以展開閱讀、下載文字檔、分享（系統分享選單，可傳到手機其他 App）。
 */
export function TranscriptCard({ itemId, name, isUploader, transcript, quota, durationSec, fromAudio }: { itemId: string; name: string; isUploader: boolean; transcript: LockerTranscript | null; quota?: TranscribeQuota; durationSec: number; /** YouTube 影片：影片檔不在我們的系統，聲音由伺服器自動取得（杜杜龍 2026-12-17）。 */ fromAudio?: boolean }) {
  const [tr, setTr] = useState(transcript);
  const [q, setQ] = useState(quota);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { config } = useUiConfig();
  useEffect(() => setTr(transcript), [transcript]);
  useEffect(() => setQ(quota), [quota]);
  const running = !!tr && tr.enabled && (tr.status === "queued" || tr.status === "working");
  const path = `/locker/items/${encodeURIComponent(itemId)}/transcript`;
  // 轉換中：上傳者的畫面每 8 秒問一次進度。
  useEffect(() => {
    if (!isUploader || !running) return;
    const t = setInterval(() => {
      api<{ transcript: LockerTranscript | null; transcribeQuota: TranscribeQuota }>("GET", path)
        .then((r) => (setTr(r.transcript), setQ(r.transcribeQuota)))
        .catch(() => undefined);
    }, 8000);
    return () => clearInterval(t);
  }, [isUploader, running, path]);
  const toggle = async (on: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ transcript: LockerTranscript | null; transcribeQuota: TranscribeQuota }>("POST", path, { on, durationSec: durationSec || 0 });
      setTr(r.transcript);
      setQ(r.transcribeQuota);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const [up, setUp] = useState(false);
  // YouTube 影片：請伺服器自動取得聲音（杜杜龍 2026-12-17）；失敗會回原因。等待時顯示瓢蟲動畫，誤觸上一頁會先提醒（「選影片或聲音檔」已於同日移除）。
  const fromYoutube = async () => {
    setErr(null);
    setUp(true);
    try {
      const r = await api<{ transcript: LockerTranscript | null; transcribeQuota: TranscribeQuota }>("POST", `${path}/fetch`, {});
      setTr(r.transcript);
      setQ(r.transcribeQuota);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setUp(false);
    }
  };
  useBusyLeavePrompt(up, "正在自動取得聲音，離開這一頁會中斷，要重新再按一次。");
  const ytOff = !config.app.ytAudio.enabled;
  const text = tr?.enabled || isUploader ? (tr?.text ?? "") : "";
  // 看的人：沒打開、或還沒有任何文字＝整張卡不顯示。
  if (!isUploader && !(tr?.enabled && text)) return null;
  const done = tr?.status === "done";
  const noQuota = !!q && !q.unlimited && q.limit <= 0;
  // YouTube 影片還沒有逐字稿時，勾選不能按（要先按「自動取得聲音」）。
  const canTurnOn = fromAudio ? !!tr : !noQuota || done || !!tr?.enabled;
  const progress = tr && tr.enabled && !done ? (tr.status === "paused" || tr.status === "failed" ? tr.note : `AI 正在轉換中${tr.partsTotal ? `（${tr.partsDone}／${tr.partsTotal} 分鐘）` : tr.partsDone ? `（已完成 ${tr.partsDone} 分鐘）` : ""}，可以先離開，轉好會留在這裡`) : "";
  return (
    <Card>
      <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>AI 逐字稿</AppText>
      {isUploader ? (
        <>
          <Check label="啟用 AI 逐字稿（把聲音轉成文字，顯示在這一頁）" value={!!tr?.enabled} disabled={busy || !canTurnOn} onChange={(v) => void toggle(v)} />
          <AppText variant="caption" tone="muted">{quotaText(q)}</AppText>
          {tr?.status === "failed" && tr.enabled && !fromAudio ? <Button variant="secondary" label="再試一次" icon="refresh-outline" disabled={busy} onPress={() => void toggle(true)} fullWidth /> : null}
          {fromAudio ? (
            <>
              <Button label={tr ? "自動取得聲音，再轉一次" : "自動取得聲音，轉成逐字稿"} icon="cloud-download-outline" disabled={ytOff || noQuota || up || running} onPress={() => void fromYoutube()} fullWidth />
              <AppText variant="caption" tone="muted">{ytOff ? "自動取得聲音目前關閉中（由杜杜龍在後台開關）。" : "按下去會由系統去拿這支 YouTube 影片的聲音來轉文字。聲音轉完文字就自動刪除。"}</AppText>
            </>
          ) : null}
          {up ? (
            <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.md }}>
              <LoadingLadybug size={72} />
              <AppText style={{ textAlign: "center", fontWeight: "700" }}>正在自動取得聲音，可能要一兩分鐘</AppText>
              <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>請先不要離開這一頁</AppText>
            </View>
          ) : null}
        </>
      ) : null}
      {err ? <NoticeBox tone="danger" text={err} /> : null}
      {progress ? <NoticeBox tone={tr?.status === "failed" ? "danger" : tr?.status === "paused" ? "warning" : undefined} text={progress} /> : null}
      {text ? (
        <>
          {tr?.enabled ? null : <AppText variant="caption" tone="muted">目前沒有啟用，別人看不到；只有你看得到下面已經轉好的文字。</AppText>}
          <Button variant="secondary" label={open ? "收起逐字稿" : done ? "展開逐字稿" : "展開已經轉好的部分"} icon={open ? "chevron-up" : "chevron-down"} onPress={() => setOpen((x) => !x)} fullWidth />
          {open ? <AppText selectable style={{ lineHeight: 28 }}>{text}</AppText> : null}
          {/* 下載與分享同一個樣式、同一列左右各半。 */}
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button label="下載文字檔" icon="download-outline" onPress={() => void saveText(name, text)} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="分享" icon="share-outline" onPress={() => void shareText(name, `${name} 逐字稿\n\n${text}`).then((r) => r === "copied" && flashText("已複製逐字稿"))} fullWidth />
            </View>
          </View>
        </>
      ) : null}
    </Card>
  );
}
