import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, LOCKER_NAME, type Rank } from "@/api/client";
import { lockerGateRank, lockerGbText, lockerQuotaRanges } from "@/features/locker/locker-quota";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, NoticeBox, Screen, Section, Select, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

const KEYS = ["lockerMinRank", "lockerTiers"] as const;
const TIER_MAX = 20;

/**
 * 設定 › Line儲存櫃 › 儲存櫃資格與容量（超級管理員，杜杜龍 2026-12-16「各種獎銜的容量大小，做一個設定管理頁面讓我可以方便調整細節或者再增加新的獎銜條件」）：
 * 最上面是「會員看到的樣子」預覽（3%～未滿15%：1GB…，和儲存櫃介紹頁同一份計算），
 * 下面調整最低獎銜、每一級（從哪個獎銜開始＋容量，可新增、移除，儲存時自動依獎銜排序）。
 * 獎銜沒有對應任何一級＝不開放使用（杜杜龍 2026-12-16 移除「沒有對應一級時的預設容量」）。
 * 整頁一個儲存鈕，離開前有未存的修改會先問。個別會員的特殊容量仍在「會員空間統計」設定。
 */
export default function LockerQuotaScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const ranks = useApi<Rank[]>("/ranks");
  const list = (ranks.data ?? []).filter((r) => r.code !== "none");
  const idx = (code: string) => list.findIndex((r) => r.code === code);
  const pick = () => Object.fromEntries(KEYS.map((k) => [k, config.app[k]])) as Pick<typeof config.app, (typeof KEYS)[number]>;
  const [v, setV] = useState(pick);
  useEffect(() => setV(pick()), KEYS.map((k) => JSON.stringify(config.app[k]))); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = KEYS.some((k) => JSON.stringify(v[k]) !== JSON.stringify(config.app[k]));
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const setTier = (i: number, p: Partial<{ rank: string; gb: number }>) => set({ lockerTiers: v.lockerTiers.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const dup = new Set(v.lockerTiers.map((t) => t.rank).filter((r, i, a) => a.indexOf(r) !== i));
  const save = async (): Promise<boolean> => {
    if (dup.size) {
      setMsg({ tone: "danger", text: "有兩級選了同一個獎銜，請改成不同的獎銜再儲存。" });
      return false;
    }
    setSaving(true);
    setMsg(null);
    try {
      const lockerTiers = [...v.lockerTiers].sort((a, b) => idx(a.rank) - idx(b.rank));
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ...v, lockerTiers } });
      reload();
      setMsg({ tone: "success", text: "已儲存。會員的儲存櫃資格與容量馬上照新設定。" });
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
  if (!canUseSuperPage(member, "admin/locker-quota")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const preview = lockerQuotaRanges(v.lockerMinRank, v.lockerTiers, ranks.data ?? []);
  const gate = lockerGateRank(v.lockerMinRank, v.lockerTiers, list);
  const nextRank = () => {
    // 新增一級：預設用「目前最高一級的下一個獎銜」，避免和現有的撞到。
    const top = Math.max(idx(v.lockerMinRank), ...v.lockerTiers.map((t) => idx(t.rank)));
    return list[Math.min(list.length - 1, top + 1)]?.code ?? "Platinum";
  };
  const rankOptions = list.map((r) => ({ key: r.code, label: `${r.name}以上` }));
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Section title="會員看到的樣子">
        <Card style={{ gap: space.sm }}>
          <AppText tone="muted">還沒開通的會員會在「{LOCKER_NAME}」介紹頁看到這張表（存檔前就會跟著你的修改變化）。</AppText>
          <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
            {preview.map((r, i) => (
              <View key={r.label} style={{ flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, backgroundColor: i % 2 ? c.surface : c.accentSoft }}>
                <AppText style={{ flex: 1, fontSize: 16 }}>{r.label}</AppText>
                <AppText style={{ fontSize: 16, fontWeight: "800", color: c.accentText }}>{lockerGbText(r.gb)}</AppText>
              </View>
            ))}
          </View>
        </Card>
      </Section>
      <Section title="誰可以擁有儲存櫃">
        <Card>
          <Select label="最低獎銜（這個獎銜以上的會員自動有自己的儲存櫃）" value={v.lockerMinRank} options={list.map((r) => ({ key: r.code, label: r.name }))} onChange={(k) => set({ lockerMinRank: k })} placeholder="請選擇獎銜" />
          <NoticeBox text="還沒到這個獎銜的會員，可以被有儲存櫃的會員加為「共同協作者」一起使用。調高門檻時，已經有儲存櫃的會員檔案不會被刪，但不會再自動擁有新的儲存櫃。" />
          {gate !== v.lockerMinRank ? <NoticeBox tone="warning" text={`最低獎銜比下面第一級容量還低：獎銜沒有對應任何一級的會員不開放使用，所以實際從「${list.find((r) => r.code === gate)?.name ?? gate}」開始。`} /> : null}
        </Card>
      </Section>
      <Section title="各獎銜的容量">
        <Card>
          <NoticeBox text="會員的獎銜達到哪一級，就用那一級的容量（取達到的最高一級）；沒有對應任何一級＝不開放使用。0GB＝不限容量。儲存時會自動依獎銜高低排好。要針對個別會員開放特殊容量，請到「會員空間統計」點那位會員的「容量」。" />
          {v.lockerTiers.map((t, i) => (
            <View key={i} style={{ gap: 4, borderWidth: dup.has(t.rank) ? 2 : 1, borderColor: dup.has(t.rank) ? c.danger : c.border, borderRadius: 12, padding: 10 }}>
              <Select label={`第 ${i + 1} 級：從哪個獎銜開始`} value={t.rank} options={rankOptions} onChange={(k) => setTier(i, { rank: k })} />
              {dup.has(t.rank) ? <AppText style={{ color: c.danger }}>這個獎銜已經有另一級了</AppText> : null}
              <Stepper label="容量" value={t.gb} min={0} max={1000} step={1} unit="GB" zero="不限容量" onChange={(n) => setTier(i, { gb: n })} />
              <Button variant="cancel" label="移除這一級" onPress={() => set({ lockerTiers: v.lockerTiers.filter((_, n) => n !== i) })} />
            </View>
          ))}
          <Button variant="secondary" label="＋ 新增一級獎銜" disabled={v.lockerTiers.length >= TIER_MAX} onPress={() => set({ lockerTiers: [...v.lockerTiers, { rank: nextRank(), gb: 10 }] })} />
          {v.lockerTiers.length >= TIER_MAX ? <AppText tone="muted">最多 {TIER_MAX} 級</AppText> : null}
        </Card>
      </Section>
    </Screen>
  );
}
