import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, DEFAULT_MEDIA_TR, type MediaTrOverview, type MediaTrSettings } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Card, Check, EmptyState, Field, NoticeBox, Screen, SettingsFooter } from "@/ui";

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

/** 可以填小數的金額欄（最多兩位小數）；打到一半的「0.」先留在畫面上。 */
function UsdRow({ title, hint, value, onChange }: { title: string; hint: string; value: number; onChange: (n: number) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState(String(value));
  useEffect(() => setText((t) => ((Number(t) || 0) === value && t !== "" ? t : String(value))), [value]);
  const edit = (raw: string) => {
    const t = (/^\d{0,3}(\.\d{0,2})?/.exec(raw.replace(/[^\d.]/g, "")) ?? [""])[0]!;
    setText(t);
    onChange(Math.min(500, Number(t) || 0));
  };
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <AppText style={{ flex: 1, fontWeight: "700" }}>{title}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.sm, backgroundColor: c.surface, minHeight: minTouch }}>
          <TextInput {...NO_AUTOFILL} value={text} onChangeText={edit} onBlur={() => setText(String(value))} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={title} style={[type.body, { width: 56, color: c.text, textAlign: "right", minHeight: minTouch }]} />
          <AppText tone="muted">美元</AppText>
        </View>
      </View>
      <AppText variant="caption" tone="muted">{hint}</AppText>
    </View>
  );
}

/**
 * 設定 › Line儲存櫃 › 逐字稿批次設定（只有超級管理員，杜杜龍 2026-12-16 指定獨立成自己的分類頁）：
 * 「逐字稿批次」的花費上限（每天＋每月）、免費額度分配、YouTube 每天幾支、同時幾段、專有名詞。
 * 整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function MediaTrSettingsScreen() {
  const { member } = useSession();
  const mt = useApi<MediaTrOverview>("/admin/media-tr");
  const mo = mt.data;
  const savedTr = mo?.settings ?? DEFAULT_MEDIA_TR;
  const [tr, setTr] = useState<MediaTrSettings>(savedTr);
  useEffect(() => setTr(savedTr), [JSON.stringify(savedTr)]); // eslint-disable-line react-hooks/exhaustive-deps
  const setT = (p: Partial<MediaTrSettings>) => setTr((x) => ({ ...x, ...p }));
  const dirty = JSON.stringify(tr) !== JSON.stringify(savedTr);
  const freeMinPerDay = mo ? Math.floor(mo.today.freeShareCap / 46.63) : 0;
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/media-tr/settings", tr);
      mt.reload();
      setMsg({ tone: "success", text: "已儲存，馬上照新設定。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setTr(savedTr);
  useUnsavedPrompt({ dirty, save, discard });
  if (!canUseSuperPage(member, "admin/media-tr-settings")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
        <Card>
          <View style={{ gap: space.md }}>
            <NoticeBox text={`費用怎麼算：轉文字用的是 Cloudflare 的 AI（Whisper）。網站每天有一份免費額度，分給逐字稿的部分一天大約可以轉 ${freeMinPerDay} 分鐘的聲音，不用錢。超過的部分每分鐘大約 ${mo ? (mo.usdPerMinute * 32).toFixed(3) : "0.016"} 元台幣（1 小時約 1 元），要不要付由下面的開關決定。`} />
            <Check label="允許超過免費額度（會收費）" value={tr.paid} onChange={(paid) => setT({ paid })} />
            <AppText variant="caption" tone="muted">關著（預設）：每天只用免費額度，用完就停，隔天自動接著做，完全不花錢，但比較慢。打開：免費的用完後繼續做，費用是月租費以外另外加在 Cloudflare 帳單上，花到下面的每天上限或每月上限就停。打開之後每個月都會自動接著花，直到您把它關掉。</AppText>
            <View style={{ opacity: tr.paid ? 1 : 0.5, gap: space.md }}>
            <UsdRow title="轉文字每天最多花多少" hint={`打開「允許超過免費額度」才有用：一天花到這個金額就停，隔天早上 8 點自動接著做，不會一天就把整個月的額度用完。${tr.dailyUsd > 0 ? `${tr.dailyUsd} 美元大約是台幣 ${Math.max(1, Math.round(tr.dailyUsd * 32))} 元，可以多轉 ${Math.round(tr.dailyUsd / (mo?.usdPerMinute || 0.000513) / 6) / 10} 小時。` : "現在是 0，等於不付費。"}`} value={tr.dailyUsd} onChange={(dailyUsd) => setT({ dailyUsd })} />
            <NumRow title="轉文字每月最多花多少" hint="這是 Cloudflare 月租費以外另外要付的錢（聽聲音打成字），和 Claude 的額度也分開算；Claude 聽不了聲音，切到 Claude 模式一樣會用到。打開「允許超過免費額度」才有用：累計到這個金額就停止付費，改用每天的免費額度慢慢做，下個月再繼續。5 美元大約可以轉 160 小時。" unit="美元" value={tr.monthlyUsd} max={500} onChange={(monthlyUsd) => setT({ monthlyUsd })} />
            </View>
            <NumRow title="免費額度最多用幾成" hint="每天的免費額度是全站 AI 功能共用的（儲存櫃逐字稿、AI 摘要…）。設 70＝逐字稿批次最多用掉 70%，剩下 30% 留給其他功能。可以填 10～100。" unit="%" value={tr.freeShare} max={100} onChange={(freeShare) => setT({ freeShare })} />
            <NumRow title="YouTube 每天最多幾支" hint={`YouTube 影片要先請外部服務（RapidAPI）取得聲音，它每個月的免費點數有限（越長的影片扣越多點）。這裡限制一天最多取幾支，0＝不限。${mo ? `今天已取 ${mo.yt.usedToday} 支；${mo.yt.keySet ? "金鑰已設定" : "金鑰還沒設定，YouTube 影片會做不了"}。` : ""}`} unit="支" value={tr.ytPerDay} max={500} onChange={(ytPerDay) => setT({ ytPerDay })} />
            <NumRow title="同時轉幾段" hint="聲音會切成一分鐘一段，同時送幾段給 AI。數字大比較快；如果常常失敗就調小。可以填 1～6，建議 3。" unit="段" value={tr.parallel} max={6} onChange={(parallel) => setT({ parallel })} />
            <Field label="常出現的專有名詞" value={tr.glossary} onChange={(glossary) => setT({ glossary })} multiline hint="用頓號分開。AI 聽到發音相近的字時會優先寫成這些詞（例如把「安利」寫成「安麗」）。最多 300 字。" />
            <AppText style={{ fontWeight: "800" }}>Claude 二次校稿</AppText>
            <NoticeBox text={`第一次聽稿是語音辨識（Whisper），常把同音字聽錯。打開後，轉好的逐字稿會在背景自動請 Claude 對照課程名稱、講者和詞庫再校一次，只改聽錯的字；以前轉好的也會一起補校。原始聽稿會保留。${mo?.review ? `目前已校完 ${mo.review.done}／${mo.review.total} 支，這個月花了約 ${mo.review.usdMonth} 美元。` : ""}`} />
            <Check label="自動請 Claude 校稿（會用到 Claude 額度）" value={tr.review ?? true} onChange={(review) => setT({ review })} />
            <AppText variant="caption" tone="muted">關著：不會自動做，但在「逐字稿批次」打開某一支的逐字稿，還是可以按「請 Claude 校稿」單獨做一支。「AI 中心」是 Cloudflare 模式時會暫停。</AppText>
            <NumRow title="校稿每月最多花多少" hint="自動和手動校稿合計，這個月到了這個金額就停，下個月再接著做。" unit="美元" value={tr.reviewUsd ?? 50} max={500} onChange={(reviewUsd) => setT({ reviewUsd })} />
            <AppText style={{ fontWeight: "800" }}>CC 字幕（照逐字稿的時間軸顯示）</AppText>
            <NoticeBox text="轉逐字稿時，AI 會順便記下每一句話是第幾秒講的（時間軸）。教材影片播放時，控制列的「CC」鈕可以開關字幕，字幕會跟著影片的時間顯示。2026-12-16 以前轉好的逐字稿沒有時間軸，要到「逐字稿批次」頁按「重做」才會有字幕。" />
            <Check label="播放器顯示「CC 字幕」按鈕" value={tr.cc} onChange={(cc) => setT({ cc })} />
            <AppText variant="caption" tone="muted">關掉＝全站的影片都不顯示 CC 鈕、也不顯示字幕。打開時，沒有字幕的影片 CC 鈕是灰色的。</AppText>
            <View style={{ opacity: tr.cc ? 1 : 0.5, gap: space.md }}>
              <Check label="有字幕的影片一打開就顯示字幕" value={tr.ccDefaultOn} onChange={(ccDefaultOn) => setT({ ccDefaultOn })} />
              <AppText variant="caption" tone="muted">關著（預設）＝要自己按 CC 才出現字幕。會員自己按過 CC 之後，就一直照他自己的選擇，不再照這裡。</AppText>
              <NumRow title="字幕字體大小" hint="已不再使用（杜杜龍 2026-12-17）：字幕預設固定 26，每個人可以在「字幕設定」自己選 26～48。" unit="級" value={tr.ccSize} max={3} onChange={(ccSize) => setT({ ccSize: Math.max(1, ccSize) })} />
              <NumRow title="字幕一句最多幾個字" hint="一句話太長時，照這個字數切成好幾句輪流顯示，可以填 8～30，預設 18。只對之後新轉（或重做）的逐字稿有效。" unit="字" value={tr.ccChars} max={30} onChange={(ccChars) => setT({ ccChars })} />
            </View>
            <AppText style={{ fontWeight: "800" }}>YouTube 背景播放</AppText>
            <Check label="手機縮小畫面時改播聲音檔" value={tr.bgAudio} onChange={(bgAudio) => setT({ bgAudio })} />
            <AppText variant="caption" tone="muted">YouTube 影片在手機縮小瀏覽器後會被 YouTube 暫停。打開這個：有保存聲音檔的 YouTube 教材，縮小的那一刻改由聲音檔從同一秒接著播，回到畫面再接回影片。只有取得過聲音的影片（按過「自動取得聲音」或做過逐字稿批次）才有聲音檔；沒有的影片維持原樣。</AppText>
            {mo && !mo.mux.apiSet ? <NoticeBox tone="warning" text="影片服務（Mux）的金鑰沒有設定，放在 Mux 的影片會做不了；聲音檔與 YouTube 不受影響。" /> : null}
          </View>
        </Card>
    </Screen>
  );
}
