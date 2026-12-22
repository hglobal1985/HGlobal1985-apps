import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, DEFAULT_YT_AUDIO, YT_AUDIO_COST, YT_PROVIDERS, ytProviderLabel, type YtAudioSettings, type YtAudioStatus, type YtAudioTest } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { openLinkUrl } from "@/lib/open-link";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, Field, Icon, NoticeBox, Screen, Section, SegmentTabs, SettingsFooter } from "@/ui";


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
 * YouTube 影片要轉逐字稿時，由外部服務（RapidAPI，多款接力，清單在 YT_PROVIDERS；杜杜龍 2026-12-22）把聲音做成 MP3 給我們。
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
  const dirty = JSON.stringify(v) !== JSON.stringify(saved) || user.trim() !== savedUser;
  const set = (p: Partial<YtAudioSettings>) => setV((x) => ({ ...x, ...p }));
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      if (v.cut && !(HMS.test(v.sStart) && HMS.test(v.sEnd))) throw new Error("「只取影片的一段」打開時，開始與結束時間都要填，格式是 時:分:秒，例如 00:05:00");
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ytAudio: v } });
      if (user.trim() !== savedUser) await api("PUT", "/admin/yt-audio/account", { rapidUser: user.trim() });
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
  const discard = () => (setV(saved), setUser(savedUser));
  useUnsavedPrompt({ dirty, save, discard });

  const [url, setUrl] = useState("");
  const [testId, setTestId] = useState<string>(YT_PROVIDERS[0]!.id);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<YtAudioTest | null>(null);
  const [rawOpen, setRawOpen] = useState(false); // 測試成功時，對方回傳的英文內容先收起來（杜杜龍 2026-12-22：成功卻以為是錯誤訊息）
  const [openLog, setOpenLog] = useState<number | null>(null);
  const test = async () => {
    setTesting(true);
    setResult(null);
    setRawOpen(false);
    setMsg(null);
    try {
      setResult(await api<YtAudioTest>("POST", "/admin/yt-audio/test", { url: url.trim(), provider: testId }));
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
      <NoticeBox text="這是做什麼的：YouTube 影片不在我們的系統裡，要轉逐字稿得先拿到它的聲音。按檔案頁的「自動取得聲音」時，系統會把影片編號交給外部服務（RapidAPI 上的幾款 API 接力），它把聲音做成 MP3，我們下載回來、轉成文字，聲音檔會永久保存並跟這支影片綁定（之後背景播放、再次分析說話人都用同一份，不用再重新取得）。" />
      <Section title="API 接力">
        <Card style={{ gap: space.md }}>
          <SegmentTabs value={v.only ? "one" : "relay"} onChange={(k) => set({ only: k === "one" ? v.only || YT_PROVIDERS[0]!.id : "" })} options={[{ key: "relay", label: "自動接力" }, { key: "one", label: "只用指定的一款" }]} />
          <AppText variant="caption" tone="muted">{v.only ? "只用下面勾選的那一款；它的免費額度用完就停，等恢復後自動接著做，不會換別款。" : "所有 YouTube 影片都先交給繁星捕手；它拿不到或排隊滿了，才由上往下輪流用後面幾款：免費額度用完、或這款拿不到聲音，就自動換下一款。每一款都停在免費額度，不會產生費用；全部用完就等到最早恢復的那一款，再自動接著做。拿到的聲音會自動交給逐字稿。"}</AppText>
          {YT_PROVIDERS.map((p) => {
            const now = st.data?.providers?.find((x) => x.id === p.id);
            const skip = !!v.only && v.only !== p.id;
            return (
              <View key={p.id} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md, gap: space.xs, opacity: skip ? 0.5 : 1 }}>
                {v.only ? <Check label={`只用${p.id === "catcher" ? "" : " "}${ytProviderLabel(p.id)}`} value={v.only === p.id} onChange={() => set({ only: p.id })} /> : null}
                <AppText variant="headline">{p.id === "catcher" ? "首選：繁星捕手（自己的服務）" : `${ytProviderLabel(p.id)}：${p.name}（作者 ${p.by}）`}</AppText>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon name={now?.until ? "pause-circle" : "checkmark-circle"} size={20} color={now?.until ? c.danger : c.success} />
                  <AppText style={{ flex: 1 }}>{!now ? "讀取中…" : now.until ? `休息中：${now.why}，${timeText(now.until)} 恢復` : "可以使用"}</AppText>
                </View>
                <AppText>{p.free.limit ? `免費額度：${p.free.per === "day" ? "每天" : "每月"} ${p.free.limit} ${p.free.unit}，已用 ${now?.used ?? 0} ${p.free.unit}` : `沒有次數限制，這個月用了 ${now?.used ?? 0} ${p.free.unit}`}</AppText>
                <AppText variant="caption" tone="muted">{p.rule}</AppText>
                <AppText selectable variant="caption" tone="muted">{`主機名稱：${p.host}`}</AppText>
                <AppText selectable variant="caption" tone="muted">{p.url}</AppText>
                <Button label={p.id === "catcher" ? "打開繁星捕手" : "打開 RapidAPI 的這一頁"} variant="secondary" icon="open-outline" onPress={() => void openLinkUrl(p.url)} />
              </View>
            );
          })}
          <AppText variant="caption" tone="muted">RapidAPI 上同名的服務很多，主機名稱一樣的才是網站在用的。RapidAPI 的每一款都要用同一個帳號先按「訂閱免費方案」才能用。繁星捕手是自己的服務，不經過 RapidAPI，金鑰放在 Cloudflare 後台，名稱 CATCHER_API_KEY。</AppText>
        </Card>
      </Section>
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
          <AppText variant="caption" tone="muted">第 1 款的點數怎麼算：只有成功拿到聲音才扣，看影片長度：{YT_AUDIO_COST.map(([max, cost]) => `${max} 分鐘內 ${cost} 點`).join("、")}。用量是我們自己算的，實際以 RapidAPI 後台為準；對方回報剩 0 時也會馬上停。</AppText>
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
      <Section title="第 1 款的下載通行設定（很重要）">
        <Card style={{ gap: space.sm }}>
          <NoticeBox text="第 1 款 API 給的 MP3 下載網址有防盜連：從伺服器去下載常常會被擋（回 404）。對方的解法是：下載時附上你的 RapidAPI 使用者名稱，它就會放行。所以這一欄請一定要填。" />
          <Field label="RapidAPI 使用者名稱" value={user} onChange={setUser} placeholder="例如 TestUsername" />
          <AppText variant="caption" tone="muted">去哪裡找：登入 rapidapi.com → 點右上角的頭像 → 選單最上面顯示的那個名字（英文、數字，沒有空白）就是使用者名稱；不是信箱、也不是金鑰。大小寫要一模一樣。這個名稱只存在我們的資料庫、只有這一頁看得到，不會顯示給其他人。填好要按最下面的「儲存」。</AppText>
        </Card>
      </Section>
      <Section title="第 1 款的參數">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="這款 API 一共有四個參數：影片編號（id）、只取一段（cut）、開始時間（sStart）、結束時間（sEnd）。影片編號由系統從 YouTube 網址自動取出，不用設定。聲音格式固定是 MP3（128kbps），沒有其他格式或音質可以選。" />
          <View style={{ gap: 4 }}>
            <Check label="只取影片的一段（cut）" value={v.cut} onChange={(on) => set({ cut: on })} />
            <AppText variant="caption" tone="muted">一般請保持關閉＝整支影片的聲音都拿。打開後，「每一支」影片都只會拿下面這段時間的聲音（逐字稿也只有這一段），而且每次多扣 1 點額度。只有在臨時要處理某一支很長的影片、只需要其中一段時才打開，用完記得關掉。其他款沒有這個功能，打開後只會用第 1 款。</AppText>
          </View>
          <View style={{ gap: 4, opacity: v.cut ? 1 : 0.5 }}>
            <Field label="開始時間（sStart）" value={v.sStart} onChange={(t) => set({ sStart: t.trim() })} placeholder="00:00:00" />
            <Field label="結束時間（sEnd）" value={v.sEnd} onChange={(t) => set({ sEnd: t.trim() })} placeholder="00:30:00" />
            <AppText variant="caption" tone="muted">格式固定是「時:分:秒」，各兩位數，例如從第 5 分鐘到第 35 分鐘就填 00:05:00 和 00:35:00。上面的開關沒有打開時，這兩欄不會生效。</AppText>
          </View>
        </Card>
      </Section>
      <Section title="第 1 款的等待與再試">
        <Card style={{ gap: space.md }}>
          <NoticeBox text="為什麼需要：對方收到影片編號後要花時間下載、轉成 MP3，這段期間我們問它，它會回「製作中」；我們要隔一下再問，直到它說「好了」。製作中的詢問不扣額度，所以可以問得勤一點（官方建議每 1 秒問一次）。下載聲音檔失敗時也會自動再試，最多 5 次。" />
          <NumRow title="最多再問幾次" unit="次" max={300} value={v.retries} onChange={(n) => set({ retries: n })} hint={`第一次問完後，最多再問這麼多次（預設 ${DEFAULT_YT_AUDIO.retries}）。問完還沒好就告訴使用者「請晚一點再試」（對方會繼續做，晚點再按一次通常就能直接拿到）。影片越長對方做越久，長影片常失敗的話把這個調大。`} />
          <NumRow title="每次再問前等幾秒" unit="秒" max={60} value={v.retryWaitSec} onChange={(n) => set({ retryWaitSec: Math.max(1, n) })} hint={`預設 ${DEFAULT_YT_AUDIO.retryWaitSec} 秒，最少 1 秒、最多 60 秒。`} />
          <AppText tone="muted">照目前的設定：最久會等對方大約 {waitTotal} 秒（{Math.ceil(waitTotal / 60)} 分鐘左右），等待時畫面會顯示瓢蟲動畫。</AppText>
        </Card>
      </Section>
      <Section title="第 2 款的參數">
        <Card>
          <NoticeBox text="這款 API 只有一個參數：影片網址（url），系統會自動帶入，所以沒有欄位可以設定。聲音格式固定是 MP3，對方沒有提供 M4A 或音質的選項。" />
        </Card>
      </Section>
      <Section title="第 3 款的參數">
        <Card>
          <NoticeBox text="這款 API 有兩個參數：影片網址（url）系統會自動帶入；格式（format）固定用 MP3，因為逐字稿只需要聲音。其他選項都是影片畫質，檔案大很多，不適合。對方的下載網址大約 1 分鐘就過期，系統拿到會馬上下載；過期就重新要一個（再扣 1 次）。" />
        </Card>
      </Section>
      <Section title="繁星捕手">
        <Card>
          <NoticeBox text="繁星捕手不用設定：系統會自動請它把影片做成 MP3，等它做好再下載。這把金鑰可以操作你的 YouTube 頻道，但網站只用來取聲音，不會上傳或更動頻道。" />
        </Card>
      </Section>
      <Section title="測試">
        <Card>
          <AppText variant="caption" tone="muted">貼一個 YouTube 影片網址，看對方現在回什麼。只測「拿不拿得到聲音檔」，不會存檔、也不會轉逐字稿；成功的話和正式使用一樣會扣額度（半小時內的影片 1 點），建議用短影片測。測試成功時，如果那一款正在休息，會馬上恢復接力。用的是已經儲存的設定（上面改了要先按儲存）。</AppText>
          <SegmentTabs value={testId} onChange={setTestId} options={YT_PROVIDERS.map((p) => ({ key: p.id as string, label: ytProviderLabel(p.id) }))} />
          <Field label="YouTube 影片網址" value={url} onChange={setUrl} placeholder="https://youtu.be/…" />
          <Button label={testing ? "測試中，最多等幾分鐘…" : "開始測試"} icon="flask-outline" loading={testing} disabled={testing || !url.trim() || !st.data?.keySet} onPress={() => void test()} fullWidth />
          {result ? (
            <View style={{ gap: space.sm }}>
              <NoticeBox tone={result.ok ? "success" : "danger"} text={result.ok ? "測試成功：這一款可以正常使用，聲音檔也下載得到。" : result.message} />
              {result.ok ? <Button variant="secondary" label={rawOpen ? "收起技術內容" : "看技術內容"} icon={rawOpen ? "chevron-up" : "chevron-down"} onPress={() => setRawOpen(!rawOpen)} /> : null}
              {!result.ok || rawOpen ? <>
              <AppText>花了 {(result.ms / 1000).toFixed(1)} 秒；對方回應代碼 {result.status || "（沒有回應）"}（200＝正常、429＝額度用完、401／403＝金鑰有問題）</AppText>
              {result.linkHost ? <AppText>聲音檔放在：{result.linkHost}</AppText> : null}
              {result.download ? <AppText>試著下載的結果：{result.download}（200＝下載得到；404＝被對方擋下，第 1 款請檢查上面的 RapidAPI 使用者名稱）</AppText> : null}
              {result.raw ? (
                <>
                  <AppText variant="caption" tone="muted">對方回傳的原始內容（給工程師看的，回報問題時可以截圖這一段）：</AppText>
                  <AppText selectable variant="caption" style={{ backgroundColor: c.surfaceMuted, padding: space.sm, borderRadius: radius.md }}>{result.raw}</AppText>
                </>
              ) : null}
              </> : null}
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
                <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{l.kind === "test" ? "後台測試" : l.itemName || "（找不到對應的檔案名稱）"}</AppText>
                <AppText variant="caption" tone="muted">{timeText(l.at)}・{Math.round(l.ms / 1000)} 秒</AppText>
              </View>
              <AppText variant="caption" style={{ color: l.ok ? c.textMuted : c.danger }}>{`${ytProviderLabel(l.provider)}：${l.note}`}</AppText>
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
