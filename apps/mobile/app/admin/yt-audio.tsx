import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, DEFAULT_YT_AUDIO, YT_AUDIO_LANGS, type YtAudioSettings, type YtAudioStatus, type YtAudioTest } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, Field, Icon, NoticeBox, Screen, Section, SegmentTabs, Select, SettingsFooter } from "@/ui";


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
 * YouTube 影片要轉逐字稿時，由外部服務（RapidAPI 上的「YouTube Audio」youtube-audio1，杜杜龍指定唯一使用）把聲音做成檔案給我們。
 * 這款 API 的參數只有兩個：url（影片網址，系統自動帶）與 hl（訊息語言）；回傳六種格式的下載網址，我們選 M4A 或 MP3。
 * 這一頁放這款 API 的全部參數，加上「我們自己怎麼用它」的設定、測試與紀錄。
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
      <NoticeBox text="這是做什麼的：YouTube 影片不在我們的系統裡，要轉逐字稿得先拿到它的聲音。按檔案頁的「自動取得聲音」時，系統會把 YouTube 網址交給外部服務「YouTube Audio」（RapidAPI 上的 youtube-audio1），它把聲音做成檔案，我們下載回來、轉成文字，轉完就把聲音檔刪掉。影片最長可以到 8 小時。" />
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Icon name="calendar-outline" size={22} color={c.accentText} />
            <AppText style={{ flex: 1 }}>這個月已經向對方呼叫 {st.data?.callsMonth ?? 0} 次（免費方案每月 100 次）</AppText>
          </View>
          <AppText variant="caption" tone="muted">「呼叫」怎麼算：我們每問對方一次就算 1 次。一支影片通常要問好幾次（第一次請它開始做，之後每隔幾秒問「好了沒」），所以一支影片可能用掉 2～10 次，影片越長用越多。免費方案（Basic）每月 100 次、用完就停、不會自動收費，大約只夠 10～30 支影片。付費方案：Pro 每月 10 美元（每天 1000 次）、Ultra 每月 40 美元（每天 1 萬次）。另外 RapidAPI 有「流量費」：每月 10GB 內免費，超過每 1MB 收 0.001 美元。這裡的次數是我們自己記的，實際以 RapidAPI 後台為準。</AppText>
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
          <NumRow title="每天最多幾次" unit="次" max={5000} value={v.dailyCap} onChange={(n) => set({ dailyCap: n })} hint={`這裡算的是「按幾次自動取得聲音／測試」（不是呼叫次數）。到了這個數字，當天就不再呼叫對方，避免一下子把每月 100 次用光（預設 ${DEFAULT_YT_AUDIO.dailyCap}）。升級付費方案後可以調高；填 0＝不設上限。`} />
          <NumRow title="聲音檔最大多少 MB" unit="MB" max={2000} value={v.maxMb} onChange={(n) => set({ maxMb: n })} hint={`下載回來的聲音檔超過這個大小就放棄。M4A 大約每小時 60MB、MP3 大約每小時 60～140MB，預設 ${DEFAULT_YT_AUDIO.maxMb}MB 大約可以收 4～10 小時的影片。最小 10。`} />
        </Card>
      </Section>
      <Section title="這款 API 的參數">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="這款 API 一共只有兩個參數：影片網址（url）和訊息語言（hl）。影片網址由系統自動帶入（一般影片走 /youtube，Shorts 短影片自動改走 /shorts），不用設定。" />
          <View style={{ gap: 4 }}>
            <Select label="訊息語言（hl）" value={v.hl} options={YT_AUDIO_LANGS.map(([key, name]) => ({ key, label: `${name}（${key}）` }))} onChange={(k) => set({ hl: k })} />
            <AppText variant="caption" tone="muted">對方回報進度或錯誤時，那一句說明文字用哪一種語言。官方只提供這 21 種，沒有中文；它只影響後台紀錄裡「對方說了什麼」那一句，不影響聲音和逐字稿。看不懂其他語言的話維持英文就好（預設）。</AppText>
          </View>
          <View style={{ gap: 4 }}>
            <AppText style={{ fontWeight: "700" }}>要拿哪一種聲音格式</AppText>
            <SegmentTabs value={v.format} options={[{ key: "m4a", label: "M4A（建議）" }, { key: "mp3", label: "MP3" }]} onChange={(k) => set({ format: k as "m4a" | "mp3" })} />
            <AppText variant="caption" tone="muted">這款 API 做好後會一次給六種格式（Mp3、M4a、Wma、Aac、Ogg、Opus）的下載網址，這裡選我們要下載哪一種。M4A 是 YouTube 原本的聲音、檔案小、音質最好；MP3 是轉過一次的、檔案較大。Wma、Aac、Ogg、Opus 我們的系統沒辦法切成一分鐘一段，所以不能選。選的格式對方沒有給的時候，系統會自動改拿另一種。兩種轉出來的逐字稿品質幾乎一樣。</AppText>
          </View>
        </Card>
      </Section>
      <Section title="等待與再試">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="為什麼需要：對方收到網址後要花時間下載、轉檔，這段期間我們問它，它會回「製作中」和進度百分比；我們要隔幾秒再問一次，直到它說「好了」。每問一次都算 1 次呼叫，所以等久一點再問比較省次數。下載聲音檔失敗時也用同樣的次數與秒數再試（再試下載不算呼叫）。" />
          <NumRow title="最多再問幾次" unit="次" max={30} value={v.retries} onChange={(n) => set({ retries: n })} hint={`第一次問完後，最多再問這麼多次（預設 ${DEFAULT_YT_AUDIO.retries}）。問完還沒好就告訴使用者「請晚一點再試」（對方通常會繼續做，晚點再按一次就能直接拿到）。`} />
          <NumRow title="每次再問前等幾秒" unit="秒" max={60} value={v.retryWaitSec} onChange={(n) => set({ retryWaitSec: n })} hint={`預設 ${DEFAULT_YT_AUDIO.retryWaitSec} 秒，最少 3 秒、最多 60 秒。秒數調大＝比較省呼叫次數，但使用者等比較久。`} />
          <AppText tone="muted">照目前的設定：一支影片最多用掉 {v.retries + 1} 次呼叫、最久等大約 {waitTotal} 秒（{Math.ceil(waitTotal / 60)} 分鐘左右）。</AppText>
        </Card>
      </Section>
      <Section title="測試">
        <Card>
          <AppText variant="caption" tone="muted">貼一個 YouTube 影片網址，看對方現在回什麼。只測「拿不拿得到聲音檔」，不會存檔、也不會轉逐字稿；和正式使用一樣會用掉好幾次呼叫（每月 100 次），請省著用。用的是已經儲存的設定（上面改了要先按儲存）。</AppText>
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
