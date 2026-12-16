import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, DEFAULT_YT_AUDIO, type YtAudioSettings, type YtAudioStatus, type YtAudioTest } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, Field, Icon, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";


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

const timeText = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * 設定 › Line儲存櫃 › YouTube 取得聲音（只有超級管理員，杜杜龍 2026-12-17）：
 * YouTube 影片要轉逐字稿時，由外部服務（RapidAPI 上的「Youtube MP4/MP3 Downloader」）把聲音做成 M4A 給我們。
 * 這個服務本身只收一個參數（YouTube 網址），沒有音質等選項；這一頁放的是「我們自己怎麼用它」的所有設定、測試與紀錄。
 * 設定整頁一個儲存鈕，離開前有未存的修改會先問；測試按了就執行（算一次呼叫）。
 */
export default function YtAudioScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const saved = config.app.ytAudio;
  const [v, setV] = useState<YtAudioSettings>(saved);
  useEffect(() => setV(saved), [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const set = (p: Partial<YtAudioSettings>) => setV((x) => ({ ...x, ...p }));
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ytAudio: v } });
      reload();
      setMsg({ tone: "success", text: "已儲存，馬上照新設定。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setV(saved);
  useUnsavedPrompt({ dirty, save, discard });

  const st = useApi<YtAudioStatus>("/admin/yt-audio");
  const [url, setUrl] = useState("");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<YtAudioTest | null>(null);
  const [openLog, setOpenLog] = useState<number | null>(null);
  const test = async () => {
    setTesting(true);
    setResult(null);
    setMsg(null);
    try {
      setResult(await api<YtAudioTest>("POST", "/admin/yt-audio/test", { url: url.trim() }));
      st.reload();
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  if (!canUseSuperPage(member, "admin/yt-audio")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const used = st.data?.usedToday ?? 0;
  const waitTotal = v.retries * v.retryWaitSec;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text="這是做什麼的：YouTube 影片不在我們的系統裡，要轉逐字稿得先拿到它的聲音。按檔案頁的「自動取得聲音」時，系統會把 YouTube 網址交給一家外部服務（RapidAPI 上的「Youtube MP4/MP3 Downloader」），它把聲音做成 M4A 檔，我們下載回來、轉成文字，轉完就把聲音檔刪掉。" />
      <Section title="目前狀態">
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Icon name={st.data?.keySet ? "checkmark-circle" : "alert-circle"} size={22} color={st.data?.keySet ? c.success : c.danger} />
            <AppText style={{ flex: 1 }}>{st.data ? (st.data.keySet ? "金鑰已設定" : "還沒有設定金鑰") : "讀取中…"}</AppText>
          </View>
          <AppText variant="caption" tone="muted">金鑰＝你在 RapidAPI 申請到的那一串密碼，放在 Cloudflare 後台（Workers › learn › 設定 › 變數與機密，名稱 RAPIDAPI_KEY）。為了安全，這一頁不能看也不能改金鑰；要換金鑰請到 Cloudflare 後台改。</AppText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Icon name="speedometer-outline" size={22} color={c.accentText} />
            <AppText style={{ flex: 1 }}>今天已經用了 {used} 次{v.dailyCap ? `（我們的上限 ${v.dailyCap} 次）` : "（沒有設上限）"}</AppText>
          </View>
          <AppText variant="caption" tone="muted">對方的免費方案（Basic）：每月 100 次「下載」，用完就停、不會自動收費；1 小時以內的影片算 1 次，超過 1 小時的影片免費方案不能用（付費方案：10 美元／月 1 萬次、影片最長 2 小時）。每按一次「自動取得聲音」或下面的「測試」都會用掉 1 次。另外 RapidAPI 有「流量費」：每月 10GB 內免費，超過每 1MB 收 0.001 美元，請偶爾到 RapidAPI 後台看一下用量。</AppText>
        </Card>
      </Section>
      <Section title="總開關">
        <Card>
          <Check label="開放「自動取得聲音」" value={v.enabled} onChange={(on) => set({ enabled: on })} />
          <AppText variant="caption" tone="muted">關掉並儲存後，檔案頁的「自動取得聲音」按鈕會變成灰色不能按，並寫明「目前關閉中」。對方服務出問題、或不想再用時，關這個就好，已經轉好的逐字稿不受影響。</AppText>
        </Card>
      </Section>
      <Section title="用量與限制">
        <Card style={{ gap: space.md }}>
          <NumRow title="每天最多幾次" unit="次" max={5000} value={v.dailyCap} onChange={(n) => set({ dailyCap: n })} hint={`保險用：到了這個次數，當天就不再呼叫對方，避免一下子把每月 100 次用光（預設 ${DEFAULT_YT_AUDIO.dailyCap}）。填 0＝不設上限。`} />
          <NumRow title="聲音檔最大多少 MB" unit="MB" max={2000} value={v.maxMb} onChange={(n) => set({ maxMb: n })} hint={`下載回來的聲音檔超過這個大小就放棄。M4A 大約每小時 60MB，預設 ${DEFAULT_YT_AUDIO.maxMb}MB 大約可以收 4～10 小時的影片。最小 10。`} />
        </Card>
      </Section>
      <Section title="下載失敗時自動再試">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="為什麼需要：對方做好聲音檔後給我們一個下載網址，偶爾第一次下載會失敗，等幾秒再試通常就好了。（對方「製作中」的等待是另一回事：系統固定每 3 秒問一次進度，最多等 4 分鐘。）" />
          <NumRow title="最多再試幾次" unit="次" max={20} value={v.retries} onChange={(n) => set({ retries: n })} hint={`第一次下載失敗後，最多再試這麼多次（預設 ${DEFAULT_YT_AUDIO.retries}）。填 0＝不再試。再試下載不會多算對方的次數。`} />
          <NumRow title="每次再試前等幾秒" unit="秒" max={30} value={v.retryWaitSec} onChange={(n) => set({ retryWaitSec: n })} hint={`預設 ${DEFAULT_YT_AUDIO.retryWaitSec} 秒，最少 2 秒、最多 30 秒。`} />
          <AppText tone="muted">照目前的設定：最久會等大約 {waitTotal} 秒（{Math.ceil(waitTotal / 60)} 分鐘左右）才告訴使用者失敗。影片越長，對方準備越久，可以把次數調高。</AppText>
        </Card>
      </Section>
      <Section title="進階：換別家服務時才需要改">
        <Card>
          <NoticeBox tone="warning" text="平常不要動這兩格。只有對方改版換了主機或路徑時才需要改（換成別家服務不能只改這兩格，要請工程師改程式）；改錯會讓「自動取得聲音」全部失敗。格式不對的內容儲存時會自動改回預設值。" />
          <Field label="服務主機" value={v.host} onChange={(t) => set({ host: t.trim() })} hint={`RapidAPI 上每個服務都有自己的主機名稱（在該服務頁面的程式範例裡，x-rapidapi-host 後面那一串），一定是 .rapidapi.com 結尾。預設：${DEFAULT_YT_AUDIO.host}`} />
          <Field label="呼叫路徑" value={v.path} onChange={(t) => set({ path: t.trim() })} hint={`「建立下載工作」的路徑（問進度會自動在後面加 /status）。對方改版時才需要改。預設：${DEFAULT_YT_AUDIO.path}`} />
          <AppText variant="caption" tone="muted">這家服務可以選的參數（種類、音質格式、語言…）系統已經固定用「只要聲音、M4A 格式、原始語言」：M4A 是免費方案能拿到的最好音質；MP3 要每月 50 美元的方案才有，而且逐字稿用不到。</AppText>
          <Button variant="secondary" label="這兩格改回預設值" icon="refresh-outline" disabled={v.host === DEFAULT_YT_AUDIO.host && v.path === DEFAULT_YT_AUDIO.path} onPress={() => set({ host: DEFAULT_YT_AUDIO.host, path: DEFAULT_YT_AUDIO.path })} />
        </Card>
      </Section>
      <Section title="測試">
        <Card>
          <AppText variant="caption" tone="muted">貼一個 YouTube 影片網址，看對方現在回什麼。只測「拿不拿得到聲音檔」，不會存檔、也不會轉逐字稿；會用掉每月 100 次裡的 1 次，請省著用。用的是已經儲存的設定（上面改了要先按儲存）。</AppText>
          <Field label="YouTube 影片網址" value={url} onChange={setUrl} placeholder="https://youtu.be/…" />
          <Button label={testing ? "測試中，最多等幾分鐘…" : "開始測試"} icon="flask-outline" loading={testing} disabled={testing || !url.trim() || !st.data?.keySet} onPress={() => void test()} fullWidth />
          {result ? (
            <View style={{ gap: space.sm }}>
              <NoticeBox tone={result.ok ? "success" : "danger"} text={result.message} />
              <AppText>花了 {(result.ms / 1000).toFixed(1)} 秒；對方回應代碼 {result.status || "（沒有回應）"}（200＝正常、429＝今天次數用完、401／403＝金鑰有問題）</AppText>
              {result.linkHost ? <AppText>聲音檔放在：{result.linkHost}</AppText> : null}
              {result.download ? <AppText>試著下載的結果：{result.download}</AppText> : null}
              {result.raw ? (
                <>
                  <AppText variant="caption" tone="muted">對方回傳的原始內容（給工程師看的，回報問題時可以截圖這一段）：</AppText>
                  <AppText selectable variant="caption" style={{ backgroundColor: c.surfaceMuted, padding: space.sm, borderRadius: radius.md }}>{result.raw}</AppText>
                </>
              ) : null}
            </View>
          ) : null}
        </Card>
      </Section>
      <Section title="最近 20 筆紀錄">
        <Card>
          {st.data && !st.data.logs.length ? <AppText tone="muted">還沒有紀錄。</AppText> : null}
          {(st.data?.logs ?? []).map((l, i) => (
            <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.border, paddingTop: i ? space.sm : 0, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name={l.ok ? "checkmark-circle" : "close-circle"} size={20} color={l.ok ? c.success : c.danger} />
                <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{l.kind === "test" ? "後台測試" : l.itemName || "（檔案已刪除）"}</AppText>
                <AppText variant="caption" tone="muted">{timeText(l.at)}・{Math.round(l.ms / 1000)} 秒</AppText>
              </View>
              <AppText variant="caption" style={{ color: l.ok ? c.textMuted : c.danger }}>{l.note}</AppText>
              {l.detail ? (
                <>
                  <Button variant="secondary" label={openLog === i ? "收起原始內容" : "看對方回傳的原始內容"} icon={openLog === i ? "chevron-up" : "chevron-down"} onPress={() => setOpenLog(openLog === i ? null : i)} />
                  {openLog === i ? <AppText selectable variant="caption" style={{ backgroundColor: c.surfaceMuted, padding: space.sm, borderRadius: radius.md }}>{l.detail}</AppText> : null}
                </>
              ) : null}
            </View>
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
