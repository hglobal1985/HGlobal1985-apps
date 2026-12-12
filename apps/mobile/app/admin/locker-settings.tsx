import { useEffect, useState } from "react";
import { api, LOCKER_NAME, type LockerWechatAdmin, type Rank } from "@/api/client";
import { MemberPicker } from "@/features/assist/member-picker";
import { confirmSheet } from "@/features/confirm";
import { flashText } from "@/ui/flash-notice";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { Platform, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { AppText, Button, Card, Chips, EmptyState, NoticeBox, Screen, Section, Select, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

const KEYS = ["lockerMinRank", "lockerImgFormat", "lockerImgQuality", "lockerImgMaxSide", "lockerVideoMaxHeight", "lockerVideoKbps", "lockerVideoFps", "lockerFileMaxMb", "lockerQuotaGb", "lockerTiers"] as const;

/**
 * 設定 › Line儲存櫃 › Line儲存櫃設定（超級管理員，杜杜龍 2026-12-11）：**只對 Line儲存櫃生效**的專屬設定——
 * 誰可以擁有儲存櫃、照片的存檔格式／畫質／長邊、影片壓縮規格、單一檔案上限、每位會員的空間上限。
 * 和「儲存空間管理」裡全站的圖片、短片設定互不影響。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function LockerSettingsScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const ranks = useApi<Rank[]>("/ranks");
  const pick = () => Object.fromEntries(KEYS.map((k) => [k, config.app[k]])) as Pick<typeof config.app, (typeof KEYS)[number]>;
  const [v, setV] = useState(pick);
  useEffect(() => setV(pick()), KEYS.map((k) => JSON.stringify(config.app[k]))); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = KEYS.some((k) => JSON.stringify(v[k]) !== JSON.stringify(config.app[k]));
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ...v } });
      reload();
      setMsg({ tone: "success", text: "已儲存。之後存進 Line儲存櫃的照片、影片照新設定；已經存好的不會重壓。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setV(pick());
  useUnsavedPrompt({ dirty, save, discard });
  if (!canUseSuperPage(member, "admin/locker-settings")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text={`這一頁的設定只對「${LOCKER_NAME}」生效，和「儲存空間管理」裡全站的圖片、短片設定互不影響。`} />
      <Section title="誰可以擁有儲存櫃">
        <Card>
          <Select label="最低獎銜（這個獎銜以上的會員自動有自己的儲存櫃）" value={v.lockerMinRank} options={(ranks.data ?? []).filter((r) => r.code !== "none").map((r) => ({ key: r.code, label: r.name }))} onChange={(k) => set({ lockerMinRank: k })} placeholder="請選擇獎銜" />
          <NoticeBox text="還沒到這個獎銜的會員，可以被有儲存櫃的會員加為「共同協作者」一起使用。白金以上的會員一律看得到所有人的儲存櫃。" />
        </Card>
      </Section>
      <WechatSection />
      <Section title="照片（伺服器收到就壓縮）">
        <Card>
          <Chips title="存檔格式" value={v.lockerImgFormat} onChange={(k) => set({ lockerImgFormat: k })} options={[{ key: "avif", label: "AVIF（最省空間）" }, { key: "webp", label: "WebP" }, { key: "jpeg", label: "JPEG（相容性最好）" }]} />
          <Stepper label="畫質" hint="AVIF 建議 55～65；JPEG 建議 80～90。數字越大畫質越好、檔案越大（預設 60）" value={v.lockerImgQuality} min={30} max={100} step={5} unit="%" onChange={(n) => set({ lockerImgQuality: n })} />
          <Stepper label="長邊像素上限" hint="照片長邊縮到這個像素以內；比它小的照片不會被放大（預設 4096）" value={v.lockerImgMaxSide} min={800} max={4096} step={128} unit="px" onChange={(n) => set({ lockerImgMaxSide: n })} />
          <NoticeBox text="會員把照片下載回手機時拿到的就是這個格式。AVIF 最省空間，但部分舊手機、舊軟體打不開；如果常有人要把照片存回手機相簿，建議改用 JPEG。" />
        </Card>
      </Section>
      <Section title="容量上限">
        <Card>
          <Stepper label="單一檔案上限" hint="超過的檔案不會存（LINE 傳來的會標成失敗）。預設 200MB" value={v.lockerFileMaxMb} min={10} max={1000} step={10} unit="MB" onChange={(n) => set({ lockerFileMaxMb: n })} />
          <Stepper label="沒有對應獎銜時的空間上限" hint="會員的獎銜沒有落在下面任何一級時用這個（例如只有協作身分）。0＝不限制。預設 2GB" value={v.lockerQuotaGb} min={0} max={1000} step={1} unit="GB" zero="不限制" onChange={(n) => set({ lockerQuotaGb: n })} />
        </Card>
      </Section>
      <Section title="依獎銜分級的空間上限">
        <Card>
          <NoticeBox text="會員的獎銜達到哪一級，就用那一級的上限（取達到的最高一級）。0GB＝不限容量。要針對個別會員開放特殊容量，請到「會員空間統計」點那位會員的「容量」。" />
          {v.lockerTiers.map((t, i) => (
            <View key={i} style={{ gap: 4, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 10 }}>
              <Select label={`第 ${i + 1} 級：從哪個獎銜開始`} value={t.rank} options={(ranks.data ?? []).filter((r) => r.code !== "none").map((r) => ({ key: r.code, label: `${r.name}以上` }))} onChange={(k) => set({ lockerTiers: v.lockerTiers.map((x, n) => (n === i ? { ...x, rank: k } : x)) })} />
              <Stepper label="空間上限" value={t.gb} min={0} max={1000} step={1} unit="GB" zero="不限容量" onChange={(n) => set({ lockerTiers: v.lockerTiers.map((x, k) => (k === i ? { ...x, gb: n } : x)) })} />
              <Button variant="cancel" label="移除這一級" onPress={() => set({ lockerTiers: v.lockerTiers.filter((_, n) => n !== i) })} />
            </View>
          ))}
          <Button variant="secondary" label="＋ 新增一級" disabled={v.lockerTiers.length >= 12} onPress={() => set({ lockerTiers: [...v.lockerTiers, { rank: "Platinum", gb: 10 }] })} />
        </Card>
      </Section>
    </Screen>
  );
}

/**
 * 微信收件名單（杜杜龍 2026-12-12）：第一階段用微信測試號封測，只有名單上的會員可以用微信存檔，
 * 他們的「我」頁格子與儲存櫃標題改成「LINE微信儲存櫃」。加人、移除馬上生效（不用按下方儲存）。
 */
function WechatSection() {
  const { data, reload } = useApi<LockerWechatAdmin>("/admin/locker/wechat");
  const [picking, setPicking] = useState(false);
  const run = async (job: () => Promise<unknown>, ok: string) => {
    try {
      await job();
      flashText(ok);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const copy = () => {
    if (Platform.OS === "web" && typeof navigator !== "undefined" && data) void navigator.clipboard?.writeText(data.webhookUrl).then(() => flashText("已複製收件網址"), () => flashText("複製失敗，請手動選取"));
  };
  return (
    <Section title="微信收件名單（測試號封測）">
      <Card>
        {data ? (
          <>
            <NoticeBox tone={data.configured ? "success" : "warning"} text={data.configured ? "微信的三組代碼都已設定好。" : `微信代碼還沒設定完整：${[!data.hasAppId && "WECHAT_APPID", !data.hasSecret && "WECHAT_SECRET", !data.hasToken && "WECHAT_TOKEN"].filter(Boolean).join("、")}（在 Cloudflare 後台設定）。`} />
            <AppText variant="callout" style={{ fontWeight: "700" }}>收件網址（填到測試號頁面「介面配置資訊」的 URL）</AppText>
            <AppText selectable variant="caption">{data.webhookUrl}</AppText>
            <Button variant="secondary" label="複製收件網址" icon="copy-outline" onPress={copy} fullWidth />
            <AppText variant="caption" tone="muted">Token 欄位填你設定在 Cloudflare 的 WECHAT_TOKEN（同一組暗號）。</AppText>
            <AppText variant="callout" style={{ fontWeight: "700" }}>可以用微信存檔的會員（{data.members.length} 位）</AppText>
            {data.members.map((m) => (
              <View key={m.sub} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <AppText style={{ flex: 1 }} numberOfLines={1}>
                  {m.name || m.sub}・{m.bound ? "已綁定微信" : "還沒綁定"}
                </AppText>
                <Button variant="cancel" label="移除" onPress={() => void (async () => { if (await confirmSheet({ title: `把「${m.name || m.sub}」移出微信名單？`, message: "移除後他用微信傳的東西不會再存；已經存好的檔案不受影響。", confirmLabel: "移除", danger: true })) await run(() => api("DELETE", `/admin/locker/wechat/members/${encodeURIComponent(m.sub)}`), "已移除"); })()} />
              </View>
            ))}
            <Button label="＋ 加入會員" icon="person-add-outline" onPress={() => setPicking(true)} fullWidth />
          </>
        ) : null}
      </Card>
      {picking ? <MemberPicker title="加入微信收件名單" onClose={() => setPicking(false)} onPick={(p) => (setPicking(false), void run(() => api("POST", "/admin/locker/wechat/members", { sub: p.memberId, name: p.legalName || p.name }), `已加入「${p.name}」`))} /> : null}
    </Section>
  );
}
