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

/**
 * 設定 › Line儲存櫃 › 逐字稿批次設定（只有超級管理員，杜杜龍 2026-12-16 指定獨立成自己的分類頁）：
 * 「逐字稿批次」的花費上限、免費額度分配、YouTube 每天幾支、同時幾段、專有名詞。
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
            <AppText variant="caption" tone="muted">關著（預設）：每天只用免費額度，用完就停，隔天自動接著做，完全不花錢，但比較慢。打開：免費的用完後繼續做，費用算在 Cloudflare 帳單，最多花到下面的每月上限就停。</AppText>
            <NumRow title="每月最多花多少" hint="打開「允許超過免費額度」才有用。這個月付費累計到這個金額就自動停，下個月再繼續。5 美元大約可以轉 160 小時。" unit="美元" value={tr.monthlyUsd} max={500} onChange={(monthlyUsd) => setT({ monthlyUsd })} />
            <NumRow title="免費額度最多用幾成" hint="每天的免費額度是全站 AI 功能共用的（儲存櫃逐字稿、AI 摘要…）。設 70＝逐字稿批次最多用掉 70%，剩下 30% 留給其他功能。可以填 10～100。" unit="%" value={tr.freeShare} max={100} onChange={(freeShare) => setT({ freeShare })} />
            <NumRow title="YouTube 每天最多幾支" hint={`YouTube 影片要先請外部服務（RapidAPI）取得聲音，它每個月的免費點數有限（越長的影片扣越多點）。這裡限制一天最多取幾支，0＝不限。${mo ? `今天已取 ${mo.yt.usedToday} 支；${mo.yt.keySet ? "金鑰已設定" : "金鑰還沒設定，YouTube 影片會做不了"}。` : ""}`} unit="支" value={tr.ytPerDay} max={500} onChange={(ytPerDay) => setT({ ytPerDay })} />
            <NumRow title="同時轉幾段" hint="聲音會切成一分鐘一段，同時送幾段給 AI。數字大比較快；如果常常失敗就調小。可以填 1～6，建議 3。" unit="段" value={tr.parallel} max={6} onChange={(parallel) => setT({ parallel })} />
            <Field label="常出現的專有名詞" value={tr.glossary} onChange={(glossary) => setT({ glossary })} multiline hint="用頓號分開。AI 聽到發音相近的字時會優先寫成這些詞（例如把「安利」寫成「安麗」）。最多 300 字。" />
            {mo && !mo.mux.apiSet ? <NoticeBox tone="warning" text="影片服務（Mux）的金鑰沒有設定，放在 Mux 的影片會做不了；聲音檔與 YouTube 不受影響。" /> : null}
          </View>
        </Card>
    </Screen>
  );
}
