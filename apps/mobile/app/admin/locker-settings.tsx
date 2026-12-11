import { useEffect, useState } from "react";
import { api, LOCKER_NAME, type Rank } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { Card, Chips, EmptyState, NoticeBox, Screen, Section, Select, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

const KEYS = ["lockerMinRank", "lockerImgFormat", "lockerImgQuality", "lockerImgMaxSide", "lockerVideoMaxHeight", "lockerVideoKbps", "lockerVideoFps", "lockerFileMaxMb", "lockerQuotaGb"] as const;

/**
 * 設定 › Line儲存櫃 › Line儲存櫃設定（超級管理員，杜杜龍 2026-12-11）：**只對 Line儲存櫃生效**的專屬設定——
 * 誰可以擁有儲存櫃、照片的存檔格式／畫質／長邊、影片壓縮規格、單一檔案上限、每位會員的空間上限。
 * 和「儲存空間管理」裡全站的圖片、短片設定互不影響。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function LockerSettingsScreen() {
  const { member } = useSession();
  const { config, reload } = useUiConfig();
  const ranks = useApi<Rank[]>("/ranks");
  const pick = () => Object.fromEntries(KEYS.map((k) => [k, config.app[k]])) as Pick<typeof config.app, (typeof KEYS)[number]>;
  const [v, setV] = useState(pick);
  useEffect(() => setV(pick()), KEYS.map((k) => config.app[k])); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = KEYS.some((k) => v[k] !== config.app[k]);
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
      <Section title="照片（伺服器收到就壓縮）">
        <Card>
          <Chips title="存檔格式" value={v.lockerImgFormat} onChange={(k) => set({ lockerImgFormat: k })} options={[{ key: "avif", label: "AVIF（最省空間）" }, { key: "webp", label: "WebP" }, { key: "jpeg", label: "JPEG（相容性最好）" }]} />
          <Stepper label="畫質" hint="AVIF 建議 55～65；JPEG 建議 80～90。數字越大畫質越好、檔案越大（預設 60）" value={v.lockerImgQuality} min={30} max={100} step={5} unit="%" onChange={(n) => set({ lockerImgQuality: n })} />
          <Stepper label="長邊像素上限" hint="照片長邊縮到這個像素以內；比它小的照片不會被放大（預設 4096）" value={v.lockerImgMaxSide} min={800} max={4096} step={128} unit="px" onChange={(n) => set({ lockerImgMaxSide: n })} />
          <NoticeBox text="會員把照片下載回手機時拿到的就是這個格式。AVIF 最省空間，但部分舊手機、舊軟體打不開；如果常有人要把照片存回手機相簿，建議改用 JPEG。" />
        </Card>
      </Section>
      <Section title="影片">
        <Card>
          <NoticeBox text="LINE 傳來的影片，LINE 自己已經壓過一次，伺服器先照原檔存。儲存櫃的主人或共同協作者用瀏覽器打開儲存櫃時，可以對「未壓縮」的影片按「壓縮影片」，依這裡的規格在瀏覽器內重新壓縮（時間約等於影片長度），壓完比原檔小才會換掉。" />
          <Chips title="影片畫面高度（最高）" value={String(v.lockerVideoMaxHeight)} onChange={(k) => set({ lockerVideoMaxHeight: Number(k) })} options={[{ key: "480", label: "480p" }, { key: "720", label: "720p" }, { key: "1080", label: "1080p" }]} />
          <Stepper label="影片位元率" hint="數字越大畫質越好、檔案越大（預設 2500）" value={v.lockerVideoKbps} min={500} max={8000} step={100} unit="kbps" onChange={(n) => set({ lockerVideoKbps: n })} />
          <Stepper label="影片每秒格數" hint="30 最順，24 較省空間（預設 30）" value={v.lockerVideoFps} min={15} max={60} step={5} unit="fps" onChange={(n) => set({ lockerVideoFps: n })} />
        </Card>
      </Section>
      <Section title="容量上限">
        <Card>
          <Stepper label="單一檔案上限" hint="超過的檔案不會存（LINE 傳來的會標成失敗）。預設 200MB" value={v.lockerFileMaxMb} min={10} max={1000} step={10} unit="MB" onChange={(n) => set({ lockerFileMaxMb: n })} />
          <Stepper label="每位會員的空間上限" hint="滿了就不能再存，要先刪掉一些。0＝不限制。預設 20GB" value={v.lockerQuotaGb} min={0} max={1000} step={5} unit="GB" onChange={(n) => set({ lockerQuotaGb: n })} />
        </Card>
      </Section>
    </Screen>
  );
}
