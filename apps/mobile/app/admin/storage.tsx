import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { api } from "@/api/client";
import { useUiConfig } from "@/state/ui-config";
import { confirmDanger } from "@/features/confirm";
import { Button, NoticeBox, SettingsFooter } from "@/ui";
import { centerTitle } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Card, Chips, EmptyState, ErrorView, LoadingView, Screen, Section } from "@/ui";
import { Stepper } from "@/ui/stepper";

type Kind = "image" | "doc" | "audio" | "other";
type FileSettings = { importMaxMb: number; ticketSec: number; dailyDownloads: number; dailyDownloadMb: number };
type Storage = { totalBytes: number; objectCount: number; byType: Record<Kind, number>; byCenter: ({ center: string; total: number } & Record<Kind, number>)[]; fileSettings: FileSettings };
const KINDS: { key: Kind; label: string; color: string }[] = [
  { key: "image", label: "圖片（封面、EDM、照片）", color: "#2E7D5B" },
  { key: "doc", label: "文件檔案（PDF、簡報…）", color: "#E0A91A" },
  { key: "audio", label: "音檔", color: "#3B6FB6" },
  { key: "other", label: "其他／沒有歸屬", color: "#9A9A9A" },
];

export const sizeText = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
const pct = (n: number, t: number) => (t ? `${Math.round((n / t) * 1000) / 10}%` : "0%");

/** 一條分段長條：每段依佔比著色。 */
function StackBar({ parts, total }: { parts: { color: string; value: number }[]; total: number }) {
  const { c } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: c.surfaceMuted }]} accessibilityRole="image">
      {parts.filter((p) => p.value > 0).map((p, i) => (
        <View key={i} style={{ flex: p.value / (total || 1), backgroundColor: p.color }} />
      ))}
    </View>
  );
}

/**
 * 設定 > 儲存空間管理（超級管理員，杜杜龍 2026-11-18）：整個網站雲端儲存已使用的容量、
 * 各類型檔案的佔比，以及各中心（含寰宇總部）各自佔用多少、裡面各類型各多少。大小是雲端的實際大小。
 */

/** 圖片格式簡易比較表（杜杜龍 2026-11-20）：選存檔格式時的參考。 */
const FORMAT_ROWS: { name: string; size: string; compat: string; alpha: string; pro: string; con: string }[] = [
  { name: "JPEG", size: "中", compat: "★★★ 所有裝置", alpha: "不支援（白底）", pro: "相容性最好、任何手機電腦都能顯示與下載", con: "同畫質檔案比 WebP、AVIF 大" },
  { name: "WebP", size: "小（約省 25～35%）", compat: "★★ 新手機皆可，少數舊裝置失敗", alpha: "支援", pro: "檔案小、載入快", con: "曾有 Android 手機顯示空白；部分舊軟體開不了" },
  { name: "AVIF", size: "最小（約省 40～50%）", compat: "★ 較新裝置才支援", alpha: "支援", pro: "同畫質最省空間", con: "舊手機、舊軟體常無法顯示；編碼較慢" },
];
function FormatTable() {
  const { c } = useTheme();
  return (
    <View style={[styles.fmtBox, { borderColor: c.border }]}>
      {FORMAT_ROWS.map((r, i) => (
        <View key={r.name} style={[styles.fmtRow, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
          <AppText variant="headline" style={{ fontWeight: "800" }}>
            {r.name}
          </AppText>
          <AppText variant="caption">檔案大小：{r.size}</AppText>
          <AppText variant="caption">相容性：{r.compat}</AppText>
          <AppText variant="caption">透明背景：{r.alpha}</AppText>
          <AppText variant="caption" style={{ color: c.success }}>
            優點：{r.pro}
          </AppText>
          <AppText variant="caption" style={{ color: c.danger }}>
            缺點：{r.con}
          </AppText>
        </View>
      ))}
      <AppText variant="caption" tone="muted" style={{ padding: space.sm }}>
        品牌 logo 不轉格式（要保留透明背景）；GIF 動圖不處理。透明背景的圖轉成上面格式時會用白色墊底。已經存在雲端的舊圖不會回頭轉檔。
      </AppText>
    </View>
  );
}

type RecompressStatus = { job: { running: boolean; startedAt: string | null; stoppedAt: string | null }; total: number; pending: number; done: number; skip: number; fail: number; bytes: number; saved: number; target: { format: string; quality: number } };

/** 舊照片重新壓縮（杜杜龍 2026-11-25）：把相簿裡所有舊照片依上面「相簿照片」的格式與畫質重壓、覆蓋原檔（不可復原）。按「開始」才會跑，排程每 10 分鐘分批處理，這裡每 10 秒更新進度。 */
function RecompressSection() {
  const { c } = useTheme();
  const { data, reload } = useApi<RecompressStatus>("/admin/recompress/status");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data?.job.running) return;
    const t = setInterval(reload, 10000);
    return () => clearInterval(t);
  }, [data?.job.running]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (a: "start" | "stop") => {
    if (a === "start" && !(await confirmDanger("重新壓縮所有舊照片", `會把相簿裡所有舊照片，依目前「相簿照片」設定（${data?.target.format.toUpperCase()}、畫質 ${data?.target.quality}%）重新壓縮並覆蓋原檔。站內不保留原圖，覆蓋後無法復原；已經是目標格式的會跳過。要先調整格式或畫質，請先取消、改好並儲存設定。確定開始？`, "開始重新壓縮"))) return;
    setBusy(true);
    try {
      await api("POST", `/admin/recompress/${a}`);
      reload();
    } finally {
      setBusy(false);
    }
  };
  if (!data) return null;
  const doneAll = data.total - data.pending;
  const pctDone = data.total ? Math.round((doneAll / data.total) * 100) : 0;
  return (
    <Section fold title="舊照片重新壓縮">
      <Card>
        <NoticeBox tone="warning" text="把相簿裡所有舊照片（中心 EDM、中心封面、系列與課程封面輪播、區塊相簿）依上面「相簿照片」的格式與畫質重新壓縮，覆蓋原檔，不可復原。不包含縮圖（縮圖由即時縮圖處理）、品牌 logo、課程單張封面與課表。" />
        <View style={{ height: 10, borderRadius: 5, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
          <View style={{ width: `${pctDone}%`, height: "100%", backgroundColor: c.accent }} />
        </View>
        <AppText variant="callout">{`已處理 ${doneAll} / ${data.total} 張（${pctDone}%）・${data.job.running ? "進行中" : data.pending ? "已暫停／尚未開始" : "全部完成"}`}</AppText>
        <AppText variant="caption" tone="muted">{`已重新壓縮 ${data.done} 張・跳過 ${data.skip} 張（已是目標格式或沒變小）・失敗 ${data.fail} 張・等待 ${data.pending} 張`}</AppText>
        <AppText variant="caption" tone="muted">{`目前相簿照片總大小 ${sizeText(data.bytes)}；這次已節省 ${sizeText(data.saved)}`}</AppText>
        {data.job.running ? <Button variant="cancel" label="暫停" loading={busy} onPress={() => void act("stop")} fullWidth /> : <Button label={data.done || data.skip ? "繼續重新壓縮" : "開始重新壓縮所有舊照片"} icon="contract-outline" loading={busy} disabled={!data.pending} onPress={() => void act("start")} fullWidth />}
      </Card>
    </Section>
  );
}

export default function StorageScreen() {
  const { c } = useTheme();
  const { config, reload: reloadConfig } = useUiConfig();
  const limOf = () => ({ imageMaxSide: config.app.imageMaxSide, imageQuality: config.app.imageQuality, centerMaxSide: config.app.centerMaxSide, centerQuality: config.app.centerQuality, edmMaxSide: config.app.edmMaxSide, edmQuality: config.app.edmQuality, albumFormat: config.app.albumFormat, albumQuality: config.app.albumQuality, albumScope: config.app.albumScope });
  const [lim, setLim] = useState({ imageMaxSide: config.app.imageMaxSide, imageQuality: config.app.imageQuality, centerMaxSide: config.app.centerMaxSide, centerQuality: config.app.centerQuality, edmMaxSide: config.app.edmMaxSide, edmQuality: config.app.edmQuality, albumFormat: config.app.albumFormat, albumQuality: config.app.albumQuality, albumScope: config.app.albumScope });
  useEffect(() => setLim({ imageMaxSide: config.app.imageMaxSide, imageQuality: config.app.imageQuality, centerMaxSide: config.app.centerMaxSide, centerQuality: config.app.centerQuality, edmMaxSide: config.app.edmMaxSide, edmQuality: config.app.edmQuality, albumFormat: config.app.albumFormat, albumQuality: config.app.albumQuality, albumScope: config.app.albumScope }), [config.app.imageMaxSide, config.app.imageQuality, config.app.centerMaxSide, config.app.centerQuality, config.app.edmMaxSide, config.app.edmQuality, config.app.storeFormat]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = lim.imageMaxSide !== config.app.imageMaxSide || lim.imageQuality !== config.app.imageQuality || lim.centerMaxSide !== config.app.centerMaxSide || lim.centerQuality !== config.app.centerQuality || lim.edmMaxSide !== config.app.edmMaxSide || lim.edmQuality !== config.app.edmQuality || lim.albumFormat !== config.app.albumFormat || lim.albumQuality !== config.app.albumQuality || lim.albumScope !== config.app.albumScope;
  // 封面輪播與短片（杜杜龍 2026-11-21）：輪播秒數與影片壓縮規範放在一起，一次儲存。
  const cvKeys = ["coverSec", "videoMaxHeight", "videoKbps", "videoFps", "videoMaxMb", "videoMaxSec"] as const;
  const cvOf = () => Object.fromEntries(cvKeys.map((k) => [k, config.app[k]])) as Record<(typeof cvKeys)[number], number>;
  const [cv, setCv] = useState(cvOf);
  useEffect(() => setCv(cvOf()), cvKeys.map((k) => config.app[k])); // eslint-disable-line react-hooks/exhaustive-deps
  const cvDirty = cvKeys.some((k) => cv[k] !== config.app[k]);
  const { member } = useSession();
  const [fs, setFs] = useState<FileSettings | null>(null);
  const isSuper = canUseSuperPage(member, "admin/storage"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const { data, error, loading, reload } = useApi<Storage>(isSuper ? "/admin/storage" : null);
  useEffect(() => {
    if (data) setFs(data.fileSettings);
  }, [data]);
  // 整頁只有一個「儲存」（杜杜龍 2026-11-26）：上傳／壓縮設定、封面輪播與短片、教材檔案設定一起存。
  const fsDirty = !!fs && !!data && JSON.stringify(fs) !== JSON.stringify(data.fileSettings);
  const allDirty = dirty || cvDirty || fsDirty;
  const saveAll = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      if (dirty || cvDirty) await api("PUT", "/admin/ui-config", { app: { ...config.app, ...lim, ...cv } });
      if (fsDirty && fs) await api("PUT", "/admin/files/settings", fs);
      reloadConfig();
      reload();
      setMsg({ tone: "success", text: "已儲存。之後的上傳、輪播與影片照新設定。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discardAll = () => {
    setLim({ ...limOf() });
    setCv(cvOf());
    if (data) setFs(data.fileSettings);
  };
  useUnsavedPrompt({ dirty: allDirty, save: saveAll, discard: discardAll });
  if (!isSuper) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={allDirty} saving={saving} onSave={() => void saveAll()} onDiscard={discardAll} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Section fold title="上傳設定與圖片壓縮">
        <Card>
          <NoticeBox tone="info" text="所有上傳到雲端的圖片（封面、EDM、教材圖片、雲端硬碟匯入、匯入工作…全站）都會先壓縮才存，不保留原圖；使用者下載到的就是壓縮後的版本；下載、分享到手機時不會再縮小解析度（尺寸維持站內儲存的樣子，AVIF／WebP 只換成 JPEG 格式，畫質 95）。LINE 等 App 收到照片後自己可能再壓縮，那不是行動大學控制的。長邊在上限內的圖片尺寸不變，但仍會照下面設定的畫質壓縮。" />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            各類型存檔格式比較（參考）
          </AppText>
          <NoticeBox tone="info" text="圖片存檔格式只在下面「相簿照片」設定：相簿照片與上傳當教材的圖片，格式與畫質都套用那一組；其他圖片（封面、EDM…）固定存成 JPEG，品牌 logo 保留原格式。" />
          <FormatTable />
          <NoticeBox tone="info" text="一般圖片、中心首頁圖、EDM 海報的長邊與畫質，以及下面短片的解析度、畫質、每秒格數，和「寰宇繳作業系統」共用同一份設定（杜杜龍 2026-11-26）：在任何一邊修改，另一邊約 1 分鐘內自動套用。" />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            相簿照片（獨立設定，先在「成交百寶箱」試行）
          </AppText>
          <NoticeBox tone="info" text="相簿照片與上傳當教材的圖片，格式與畫質都用這一組。先選「只有成交百寶箱」試用：之後上傳到成交百寶箱的照片與教材圖片會照這裡的格式壓縮，其他不受影響；下載、分享到手機時，會自動轉回 JPEG。實機確認沒問題，再改成「全部相簿」。舊照片不會回頭轉檔。" />
          <Chips title="套用範圍" value={lim.albumScope} onChange={(v) => setLim((x) => ({ ...x, albumScope: v }))} options={[{ key: "off", label: "不啟用" }, { key: "treasure", label: "只有成交百寶箱" }, { key: "all", label: "全部（相簿與教材圖片）" }]} />
          <Chips title="相簿存檔格式" value={lim.albumFormat} onChange={(v) => setLim((x) => ({ ...x, albumFormat: v }))} options={[{ key: "avif", label: "AVIF（預設）" }, { key: "webp", label: "WebP" }, { key: "jpeg", label: "JPEG" }]} />
          <Stepper label="相簿畫質" hint="AVIF 建議 55～65（約省 6～7 成）；數字越大畫質越好、檔案越大（預設 60）" value={lim.albumQuality} min={30} max={100} step={5} unit="%" onChange={(v) => setLim((x) => ({ ...x, albumQuality: v }))} />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            ① 中心封面照片（中心首頁圖）
          </AppText>
          <Stepper label="長邊像素" hint="中心封面要特別清楚，建議比一般高（預設 2048）" value={lim.centerMaxSide} min={800} max={4096} step={128} unit="px" onChange={(v) => setLim((x) => ({ ...x, centerMaxSide: v }))} />
          <Stepper label="畫質" hint="數字越大畫質越好、檔案越大（預設 95）" value={lim.centerQuality} min={30} max={100} step={1} unit="%" onChange={(v) => setLim((x) => ({ ...x, centerQuality: v }))} />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            ② 一般（課程、系列、區塊封面與上傳的圖片）
          </AppText>
          <Stepper label="長邊像素" hint="上傳的圖片長邊縮到這個像素以內（預設 1024）" value={lim.imageMaxSide} min={400} max={4096} step={128} unit="px" onChange={(v) => setLim((x) => ({ ...x, imageMaxSide: v }))} />
          <Stepper label="畫質" hint="數字越大畫質越好、檔案越大（預設 88）" value={lim.imageQuality} min={30} max={100} step={2} unit="%" onChange={(v) => setLim((x) => ({ ...x, imageQuality: v }))} />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            ③ EDM 海報（課程、系列的直式海報原圖）
          </AppText>
          <Stepper label="長邊像素" hint="海報上有小字與 QR code，建議維持高一點（預設 2048）" value={lim.edmMaxSide} min={800} max={4096} step={128} unit="px" onChange={(v) => setLim((x) => ({ ...x, edmMaxSide: v }))} />
          <Stepper label="畫質" hint="數字越大畫質越好、檔案越大（預設 90）" value={lim.edmQuality} min={30} max={100} step={1} unit="%" onChange={(v) => setLim((x) => ({ ...x, edmQuality: v }))} />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            ④ 人物封面照（音檔封面、分享者人物照）
          </AppText>
          <AppText variant="caption" tone="muted">
            {`原始照片保留原始尺寸（不縮長邊），畫質用「② 一般」的 ${lim.imageQuality}%；裁切後的正方形封面照「② 一般」的長邊 ${lim.imageMaxSide}px 與畫質 ${lim.imageQuality}%。`}
          </AppText>
        </Card>
      </Section>
      <RecompressSection />
      <Section fold title="封面輪播與短片">
        <Card>
          <NoticeBox tone="info" text="中心、系列、課程的封面可放不限張數的照片或 1 分鐘內的短片，會自動輪播；中心頁的「相簿」與封面輪播是同一份資料。影片在上傳者的瀏覽器內先壓縮再上傳（不需要另外付費），規範如下。" />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            輪播
          </AppText>
          <Stepper label="照片停留秒數" hint="每張照片停留幾秒後自動換下一張（影片播完才換，手指左右滑可以快速換張；預設 2 秒）" value={cv.coverSec} min={1} max={10} step={1} unit="秒" onChange={(v) => setCv((x) => ({ ...x, coverSec: v }))} />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
            短片壓縮規範
          </AppText>
          <Chips title="最高解析度（短邊）" value={String(cv.videoMaxHeight)} onChange={(v) => setCv((x) => ({ ...x, videoMaxHeight: Number(v) }))} options={[{ key: "480", label: "480p（最小）" }, { key: "720", label: "720p（預設）" }, { key: "1080", label: "1080p（最清楚）" }]} />
          <Stepper label="畫質（位元率）" hint="數字越大畫質越好、檔案越大；手機封面 2500 就很清楚（預設 2500）" value={cv.videoKbps} min={500} max={8000} step={250} unit="kbps" onChange={(v) => setCv((x) => ({ ...x, videoKbps: v }))} />
          <Stepper label="每秒影格數" hint="30 最順，24 較省空間（預設 30）" value={cv.videoFps} min={15} max={60} step={5} unit="fps" onChange={(v) => setCv((x) => ({ ...x, videoFps: v }))} />
          <Stepper label="影片最長" hint="超過就不能上傳（最長 60 秒）" value={cv.videoMaxSec} min={5} max={60} step={5} unit="秒" onChange={(v) => setCv((x) => ({ ...x, videoMaxSec: v }))} />
          <Stepper label="壓縮後的大小上限" hint="壓縮後仍超過就不能上傳，請上傳者剪短或管理員調低畫質（預設 25MB）" value={cv.videoMaxMb} min={2} max={60} step={1} unit="MB" onChange={(v) => setCv((x) => ({ ...x, videoMaxMb: v }))} />
          <NoticeBox tone="info" text="影片預設靜音播放，右下角可以手動開聲音。壓縮時間約等於影片長度（1 分鐘的影片要 1 分鐘），壓縮中請不要離開頁面。需要電腦或手機的 Chrome 等較新的瀏覽器。" />
        </Card>
      </Section>
      <Section fold title="教材檔案：從 Google 雲端硬碟匯入與下載">
        <Card>
          {fs ? (
            <>
              <Stepper label="雲端硬碟匯入的單檔上限" hint="管理員從自己的 Google 雲端硬碟匯入教材時，單檔最大多少（最多 1GB）" value={fs.importMaxMb} min={1} max={1024} step={50} unit="MB" onChange={(v) => setFs({ ...fs, importMaxMb: v })} />
              <Stepper label="下載連結有效時間" hint="學員按下載後，連結幾秒內有效（只能用一次，轉傳給別人無效）" value={fs.ticketSec} min={30} max={600} step={30} unit="秒" onChange={(v) => setFs({ ...fs, ticketSec: v })} />
              <Stepper label="每人每日下載次數" hint="24 小時內最多下載幾個檔案，防止被大量搜刮（0＝不限，管理員不受限）" value={fs.dailyDownloads} min={0} max={1000} step={10} unit="次" onChange={(v) => setFs({ ...fs, dailyDownloads: v })} />
              <Stepper label="每人每日下載流量" hint="24 小時內最多下載多少（0＝不限）" value={Math.round(fs.dailyDownloadMb / 1024)} min={0} max={1000} step={1} unit="GB" onChange={(v) => setFs({ ...fs, dailyDownloadMb: v * 1024 })} />
            </>
          ) : (
            <LoadingView />
          )}
        </Card>
      </Section>
      {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingView /> : null}
      {data ? (
        <>
          <Card>
            <AppText variant="caption" tone="muted">
              已使用的儲存空間
            </AppText>
            <AppText variant="title" style={{ fontWeight: "900" }}>
              {sizeText(data.totalBytes)}
            </AppText>
            <AppText variant="caption" tone="muted">
              共 {data.objectCount} 個檔案
            </AppText>
            <StackBar total={data.totalBytes} parts={KINDS.map((k) => ({ color: k.color, value: data.byType[k.key] }))} />
            {KINDS.map((k) => (
              <View key={k.key} style={styles.legend}>
                <View style={[styles.dot, { backgroundColor: k.color }]} />
                <AppText variant="callout" style={{ flex: 1 }}>
                  {k.label}
                </AppText>
                <AppText variant="callout" style={{ fontWeight: "700" }}>
                  {sizeText(data.byType[k.key])}・{pct(data.byType[k.key], data.totalBytes)}
                </AppText>
              </View>
            ))}
          </Card>
          <Section fold title="各中心使用量">
            {data.byCenter.length ? (
              data.byCenter.map((r) => (
                <Card key={r.center}>
                  <View style={styles.legend}>
                    <AppText variant="headline" style={{ flex: 1 }}>
                      {r.center.startsWith("（") || r.center === "寰宇總部" ? r.center : centerTitle(r.center)}
                    </AppText>
                    <AppText variant="headline" style={{ fontWeight: "900" }}>
                      {sizeText(r.total)}
                    </AppText>
                  </View>
                  <AppText variant="caption" tone="muted">
                    佔全部 {pct(r.total, data.totalBytes)}
                  </AppText>
                  <StackBar total={r.total} parts={KINDS.map((k) => ({ color: k.color, value: r[k.key] }))} />
                  <View style={styles.chips}>
                    {KINDS.filter((k) => r[k.key] > 0).map((k) => (
                      <View key={k.key} style={[styles.chip, { borderColor: c.border }]}>
                        <View style={[styles.dot, { backgroundColor: k.color }]} />
                        <AppText variant="caption">
                          {k.label.split("（")[0]} {sizeText(r[k.key])}（{pct(r[k.key], r.total)}）
                        </AppText>
                      </View>
                    ))}
                  </View>
                </Card>
              ))
            ) : (
              <EmptyState icon="cloud-outline" title="還沒有任何檔案" />
            )}
          </Section>
          <AppText variant="caption" tone="muted">
            歸屬依檔案所屬的課程主辦中心計算；系列、品牌 logo 算在寰宇總部；沒有被任何資料使用的檔案列在「沒有歸屬」。
          </AppText>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", height: 14, borderRadius: radius.pill, overflow: "hidden", marginVertical: space.xs },
  legend: { flexDirection: "row", alignItems: "center", gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  fmtBox: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  fmtRow: { padding: space.sm, gap: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
});
