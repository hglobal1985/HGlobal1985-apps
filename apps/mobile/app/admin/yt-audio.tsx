import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, DEFAULT_MEDIA_TR, DEFAULT_YT_AUDIO, YT_AUDIO_COST, type MediaTrOverview, type MediaTrSettings, type YtAudioSettings, type YtAudioStatus, type YtAudioTest } from "@/api/client";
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

const HMS = /^\d{1,2}:[0-5]\d:[0-5]\d$/;
const timeText = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * 設定 › Line儲存櫃 › YouTube 取得聲音（只有超級管理員，杜杜龍 2026-12-17）：
 * YouTube 影片要轉逐字稿時，由外部服務（RapidAPI 上的「YouTube MP3」youtube-mp36，杜杜龍指定唯一使用）把聲音做成 MP3 給我們。
 * 這款 API 的參數：id（影片編號，系統自動帶）、cut／sStart／sEnd（只取一段）；下載 MP3 時要帶 RapidAPI 使用者名稱才不會被擋（404）。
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
  const st = useApi<YtAudioStatus>("/admin/yt-audio");
  // RapidAPI 使用者名稱不放進公開的畫面設定，另外存（只有這一頁讀得到）
  const savedUser = st.data?.rapidUser ?? "";
  const [user, setUser] = useState("");
  useEffect(() => setUser(savedUser), [savedUser]);
  // 逐字稿批次的設定（杜杜龍 2026-12-17 指定從「逐字稿批次」頁搬到這一頁，跟這一頁共用同一個儲存鈕）
  const mt = useApi<MediaTrOverview>("/admin/media-tr");
  const mo = mt.data;
  const savedTr = mo?.settings ?? DEFAULT_MEDIA_TR;
  const [tr, setTr] = useState<MediaTrSettings>(savedTr);
  useEffect(() => setTr(savedTr), [JSON.stringify(savedTr)]); // eslint-disable-line react-hooks/exhaustive-deps
  const setT = (p: Partial<MediaTrSettings>) => setTr((x) => ({ ...x, ...p }));
  const trDirty = JSON.stringify(tr) !== JSON.stringify(savedTr);
  const freeMinPerDay = mo ? Math.floor(mo.today.freeShareCap / 46.63) : 0;
  const dirty = JSON.stringify(v) !== JSON.stringify(saved) || user.trim() !== savedUser || trDirty;
  const set = (p: Partial<YtAudioSettings>) => setV((x) => ({ ...x, ...p }));
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      if (v.cut && !(HMS.test(v.sStart) && HMS.test(v.sEnd))) throw new Error("「只取影片的一段」打開時，開始與結束時間都要填，格式是 時:分:秒，例如 00:05:00");
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ytAudio: v } });
      if (user.trim() !== savedUser) await api("PUT", "/admin/yt-audio/account", { rapidUser: user.trim() });
      if (trDirty) await api("PUT", "/admin/media-tr/settings", tr);
      mt.reload();
      reload();
      st.reload();
      setMsg({ tone: "success", text: "已儲存，馬上照新設定。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => (setV(saved), setUser(savedUser), setTr(savedTr));
  useUnsavedPrompt({ dirty, save, discard });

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
      <NoticeBox text="這是做什麼的：YouTube 影片不在我們的系統裡，要轉逐字稿得先拿到它的聲音。按檔案頁的「自動取得聲音」時，系統會把影片編號交給外部服務「YouTube MP3」（RapidAPI 上的 youtube-mp36），它把聲音做成 MP3（128kbps），我們下載回來、轉成文字，聲音檔會永久保存並跟這支影片綁定（之後背景播放、再次分析說話人都用同一份，不用再重新取得）。影片最長可以到 4 小時。" />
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
            <AppText style={{ flex: 1 }}>這個月大約用了 {st.data?.callsMonth ?? 0} 點額度（免費方案每月 300 點）</AppText>
          </View>
          <AppText variant="caption" tone="muted">「額度」怎麼算：對方只算成功拿到聲音的那一次，製作中的詢問和失敗都不算。一次扣幾點看影片長度：{YT_AUDIO_COST.map(([max, cost]) => `${max} 分鐘內 ${cost} 點`).join("、")}。例如 300 點可以收 300 支半小時內的影片，或 150 支一小時內的影片。免費方案（Basic）每月 300 點、用完就停、不會自動收費。付費方案：Pro 每月 20 美元（30 萬點）、Ultra 每月 60 美元（90 萬點）、Mega 每月 120 美元（180 萬點）。另外 RapidAPI 有「流量費」：每月 10GB 內免費，超過每 1MB 收 0.001 美元。這裡的點數是我們照對方的算法估的，實際以 RapidAPI 後台為準。</AppText>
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
          <NumRow title="每天最多幾次" unit="次" max={5000} value={v.dailyCap} onChange={(n) => set({ dailyCap: n })} hint={`每按一次「自動取得聲音」或後台測試算 1 次（成功失敗都算）。到了這個數字，當天就不再呼叫對方，避免一下子把每月額度用光（預設 ${DEFAULT_YT_AUDIO.dailyCap}）。填 0＝不設上限。`} />
          <NumRow title="聲音檔最大多少 MB" unit="MB" max={2000} value={v.maxMb} onChange={(n) => set({ maxMb: n })} hint={`下載回來的聲音檔超過這個大小就放棄。這款 API 給的 MP3 大約每小時 58MB，4 小時的影片約 230MB，預設 ${DEFAULT_YT_AUDIO.maxMb}MB 夠用。最小 10。`} />
        </Card>
      </Section>
      <Section title="下載通行設定（很重要）">
        <Card style={{ gap: space.sm }}>
          <NoticeBox text="這款 API 給的 MP3 下載網址有防盜連：從伺服器去下載常常會被擋（回 404）。對方的解法是：下載時附上你的 RapidAPI 使用者名稱，它就會放行。所以這一欄請一定要填。" />
          <Field label="RapidAPI 使用者名稱" value={user} onChange={setUser} placeholder="例如 TestUsername" />
          <AppText variant="caption" tone="muted">去哪裡找：登入 rapidapi.com → 點右上角的頭像 → 選單最上面顯示的那個名字（英文、數字，沒有空白）就是使用者名稱；不是信箱、也不是金鑰。大小寫要一模一樣。這個名稱只存在我們的資料庫、只有這一頁看得到，不會顯示給其他人。填好要按最下面的「儲存」。</AppText>
        </Card>
      </Section>
      <Section title="這款 API 的參數">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="這款 API 一共有四個參數：影片編號（id）、只取一段（cut）、開始時間（sStart）、結束時間（sEnd）。影片編號由系統從 YouTube 網址自動取出，不用設定。聲音格式固定是 MP3（128kbps），沒有其他格式或音質可以選。" />
          <View style={{ gap: 4 }}>
            <Check label="只取影片的一段（cut）" value={v.cut} onChange={(on) => set({ cut: on })} />
            <AppText variant="caption" tone="muted">一般請保持關閉＝整支影片的聲音都拿。打開後，「每一支」影片都只會拿下面這段時間的聲音（逐字稿也只有這一段），而且每次多扣 1 點額度。只有在臨時要處理某一支很長的影片、只需要其中一段時才打開，用完記得關掉。</AppText>
          </View>
          <View style={{ gap: 4, opacity: v.cut ? 1 : 0.5 }}>
            <Field label="開始時間（sStart）" value={v.sStart} onChange={(t) => set({ sStart: t.trim() })} placeholder="00:00:00" />
            <Field label="結束時間（sEnd）" value={v.sEnd} onChange={(t) => set({ sEnd: t.trim() })} placeholder="00:30:00" />
            <AppText variant="caption" tone="muted">格式固定是「時:分:秒」，各兩位數，例如從第 5 分鐘到第 35 分鐘就填 00:05:00 和 00:35:00。上面的開關沒有打開時，這兩欄不會生效。</AppText>
          </View>
        </Card>
      </Section>
      <Section title="等待與再試">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="為什麼需要：對方收到影片編號後要花時間下載、轉成 MP3，這段期間我們問它，它會回「製作中」；我們要隔一下再問，直到它說「好了」。製作中的詢問不扣額度，所以可以問得勤一點（官方建議每 1 秒問一次）。下載聲音檔失敗時也會自動再試，最多 5 次。" />
          <NumRow title="最多再問幾次" unit="次" max={300} value={v.retries} onChange={(n) => set({ retries: n })} hint={`第一次問完後，最多再問這麼多次（預設 ${DEFAULT_YT_AUDIO.retries}）。問完還沒好就告訴使用者「請晚一點再試」（對方會繼續做，晚點再按一次通常就能直接拿到）。影片越長對方做越久，長影片常失敗的話把這個調大。`} />
          <NumRow title="每次再問前等幾秒" unit="秒" max={60} value={v.retryWaitSec} onChange={(n) => set({ retryWaitSec: Math.max(1, n) })} hint={`預設 ${DEFAULT_YT_AUDIO.retryWaitSec} 秒，最少 1 秒、最多 60 秒。`} />
          <AppText tone="muted">照目前的設定：最久會等對方大約 {waitTotal} 秒（{Math.ceil(waitTotal / 60)} 分鐘左右），等待時畫面會顯示瓢蟲動畫。</AppText>
        </Card>
      </Section>
      <Section title="測試">
        <Card>
          <AppText variant="caption" tone="muted">貼一個 YouTube 影片網址，看對方現在回什麼。只測「拿不拿得到聲音檔」，不會存檔、也不會轉逐字稿；成功的話和正式使用一樣會扣額度（半小時內的影片 1 點），建議用短影片測。用的是已經儲存的設定（上面改了要先按儲存）。</AppText>
          <Field label="YouTube 影片網址" value={url} onChange={setUrl} placeholder="https://youtu.be/…" />
          <Button label={testing ? "測試中，最多等幾分鐘…" : "開始測試"} icon="flask-outline" loading={testing} disabled={testing || !url.trim() || !st.data?.keySet} onPress={() => void test()} fullWidth />
          {result ? (
            <View style={{ gap: space.sm }}>
              <NoticeBox tone={result.ok ? "success" : "danger"} text={result.message} />
              <AppText>花了 {(result.ms / 1000).toFixed(1)} 秒；對方回應代碼 {result.status || "（沒有回應）"}（200＝正常、429＝額度用完、401／403＝金鑰有問題）</AppText>
              {result.linkHost ? <AppText>聲音檔放在：{result.linkHost}</AppText> : null}
              {result.download ? <AppText>試著下載的結果：{result.download}（200＝下載得到；404＝被對方擋下，請檢查上面的 RapidAPI 使用者名稱）</AppText> : null}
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
      <Section title="逐字稿批次設定">
        <Card>
          <View style={{ gap: space.md }}>
            <NoticeBox text={`費用怎麼算：轉文字用的是 Cloudflare 的 AI（Whisper）。網站每天有一份免費額度，分給逐字稿的部分一天大約可以轉 ${freeMinPerDay} 分鐘的聲音，不用錢。超過的部分每分鐘大約 ${mo ? (mo.usdPerMinute * 32).toFixed(3) : "0.016"} 元台幣（1 小時約 1 元），要不要付由下面的開關決定。`} />
            <Check label="允許超過免費額度（會收費）" value={tr.paid} onChange={(paid) => setT({ paid })} />
            <AppText variant="caption" tone="muted">關著（預設）：每天只用免費額度，用完就停，隔天自動接著做，完全不花錢，但比較慢。打開：免費的用完後繼續做，費用算在 Cloudflare 帳單，最多花到下面的每月上限就停。</AppText>
            <NumRow title="每月最多花多少" hint="打開「允許超過免費額度」才有用。這個月付費累計到這個金額就自動停，下個月再繼續。5 美元大約可以轉 160 小時。" unit="美元" value={tr.monthlyUsd} max={500} onChange={(monthlyUsd) => setT({ monthlyUsd })} />
            <NumRow title="免費額度最多用幾成" hint="每天的免費額度是全站 AI 功能共用的（儲存櫃逐字稿、AI 摘要…）。設 70＝逐字稿批次最多用掉 70%，剩下 30% 留給其他功能。可以填 10～100。" unit="%" value={tr.freeShare} max={100} onChange={(freeShare) => setT({ freeShare })} />
            <NumRow title="YouTube 每天最多幾支" hint={`YouTube 影片要先請外部服務（RapidAPI）取得聲音，它每個月的免費點數有限（越長的影片扣越多點）。這裡限制一天最多取幾支，0＝不限。${mo ? `今天已取 ${mo.yt.usedToday} 支；${mo.yt.keySet ? "金鑰已設定" : "金鑰還沒設定，YouTube 影片會做不了"}。` : ""}`} unit="支" value={tr.ytPerDay} max={500} onChange={(ytPerDay) => setT({ ytPerDay })} />
            <NumRow title="同時轉幾段" hint="聲音會切成一分鐘一段，同時送幾段給 AI。數字大比較快；如果常常失敗就調小。可以填 1～6，建議 3。" unit="段" value={tr.parallel} max={6} onChange={(parallel) => setT({ parallel })} />
            <Field label="常出現的專有名詞" value={tr.glossary} onChange={(glossary) => setT({ glossary })} multiline hint="用頓號分開。AI 聽到發音相近的字時會優先寫成這些詞（例如把「安利」寫成「安麗」）。最多 300 字。" />
            {mo && !mo.mux.apiSet ? <NoticeBox tone="warning" text="影片服務（Mux）的金鑰沒有設定，放在 Mux 的影片會做不了；聲音檔與 YouTube 不受影響。" /> : null}
          </View>
        </Card>
      </Section>
    </Screen>
  );
}
