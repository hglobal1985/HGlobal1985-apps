import { useEffect, useState } from "react";
import { router } from "expo-router";
import { api, LOCKER_NAME } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { Card, Chips, EmptyState, Icon, NoticeBox, Screen, Section, SettingsFooter, SheetRow } from "@/ui";
import { Stepper } from "@/ui/stepper";

// 誰可以擁有、各獎銜容量搬到「儲存櫃資格與容量」（admin/locker-quota，杜杜龍 2026-12-16）。
const KEYS = ["lockerImgFormat", "lockerImgQuality", "lockerImgMaxSide", "lockerVideoMaxHeight", "lockerVideoKbps", "lockerVideoFps", "lockerFileMaxMb"] as const;

/**
 * 設定 › Line儲存櫃 › Line儲存櫃設定（超級管理員，杜杜龍 2026-12-11）：**只對 Line儲存櫃生效**的專屬設定——
 * 照片的存檔格式／畫質／長邊、影片壓縮規格、單一檔案上限（誰可以擁有、各獎銜容量在「儲存櫃資格與容量」）。
 * 和「儲存空間管理」裡全站的圖片、短片設定互不影響。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function LockerSettingsScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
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
      <Card>
        <SheetRow leading={<Icon name="ribbon-outline" size={22} color={c.accent} />} title="儲存櫃資格與容量" subtitle="誰可以擁有儲存櫃、各獎銜的空間上限，在這裡調整" onPress={() => router.push("/admin/locker-quota")} />
      </Card>
      <Section title="照片（伺服器收到就壓縮）">
        <Card>
          <Chips title="存檔格式" value={v.lockerImgFormat} onChange={(k) => set({ lockerImgFormat: k })} options={[{ key: "avif", label: "AVIF（最省空間）" }, { key: "webp", label: "WebP" }, { key: "jpeg", label: "JPEG（相容性最好）" }]} />
          <Stepper label="畫質" hint="AVIF 建議 55～65；JPEG 建議 80～90。數字越大畫質越好、檔案越大（預設 60）" value={v.lockerImgQuality} min={30} max={100} step={5} unit="%" onChange={(n) => set({ lockerImgQuality: n })} />
          <Stepper label="長邊像素上限" hint="照片長邊縮到這個像素以內；比它小的照片不會被放大（預設 4096）" value={v.lockerImgMaxSide} min={800} max={4096} step={128} unit="px" onChange={(n) => set({ lockerImgMaxSide: n })} />
          <NoticeBox text="會員把照片下載回手機時拿到的就是這個格式。AVIF 最省空間，但部分舊手機、舊軟體打不開；如果常有人要把照片存回手機相簿，建議改用 JPEG。" />
        </Card>
      </Section>
      <Section title="單一檔案上限">
        <Card>
          <Stepper label="單一檔案上限" hint="超過的檔案不會存（LINE 傳來的會標成失敗）。預設 200MB" value={v.lockerFileMaxMb} min={10} max={1000} step={10} unit="MB" onChange={(n) => set({ lockerFileMaxMb: n })} />
        </Card>
      </Section>
    </Screen>
  );
}
