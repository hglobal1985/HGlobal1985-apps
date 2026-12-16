import { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, TRANSCRIBE_TIER_MAX, type Rank, type TranscribeOverride } from "@/api/client";
import { MemberPicker, type PickedPerson } from "@/features/assist/member-picker";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, Icon, NoticeBox, Screen, Section, Select, SettingsFooter } from "@/ui";
import { EditSheet } from "@/features/course-edit/edit-sheet";

const KEYS = ["transcribeTiers", "transcribeYearMin", "transcribePolish"] as const;

/** 只能打整數的分鐘欄（右邊固定寫「分鐘」）。 */
function MinInput({ value, onChange, label, max = 1440 }: { value: number; onChange: (n: number) => void; label: string; max?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.sm, backgroundColor: c.surface, minHeight: minTouch }}>
      <TextInput {...NO_AUTOFILL} value={String(value)} onChangeText={(t) => onChange(Math.min(max, Number(t.replace(/\D/g, "").slice(0, 4)) || 0))} keyboardType="number-pad" inputMode="numeric" accessibilityLabel={label} style={[type.body, { width: 56, color: c.text, textAlign: "right", minHeight: minTouch }]} />
      <AppText tone="muted">分鐘</AppText>
    </View>
  );
}

/**
 * 設定 › Line儲存櫃 › AI 逐字稿額度（超級管理員，杜杜龍 2026-12-16）：
 * 每位上傳者每天可以轉的分鐘數＝依獎銜（取達到的最高一級）＋年資等級 × 每年加碼＋特殊會員加碼。
 * 上半部（各獎銜分鐘數、每多一年加幾分鐘）整頁一個儲存鈕，離開前有未存的修改會先問；
 * 下半部「特殊會員」每一位按儲存就生效（0＝無限量使用）。寰宇創辦人固定無限量，不用加。
 */
export default function TranscribeQuotaScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const ranks = useApi<Rank[]>("/ranks");
  const list = (ranks.data ?? []).filter((r) => r.code !== "none");
  const idx = (code: string) => list.findIndex((r) => r.code === code);
  const rankName = (code: string) => list.find((r) => r.code === code)?.name ?? code;
  const pick = () => Object.fromEntries(KEYS.map((k) => [k, config.app[k]])) as Pick<typeof config.app, (typeof KEYS)[number]>;
  const [v, setV] = useState(pick);
  // touched＝杜杜龍真的動過欄位才算「有修改」。設定從伺服器更新進來的那一瞬間，畫面上的值會短暫和新設定不同；
  // 以前那一瞬間被當成「有修改」，離開前詢問的機制就多記又退掉一筆瀏覽紀錄，進這一頁會卡成一片白（杜杜龍 2026-12-17 回報）。
  const [touched, setTouched] = useState(false);
  useEffect(() => (setV(pick()), setTouched(false)), KEYS.map((k) => JSON.stringify(config.app[k]))); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = touched && KEYS.some((k) => JSON.stringify(v[k]) !== JSON.stringify(config.app[k]));
  const set = (p: Partial<typeof v>) => (setTouched(true), setV((x) => ({ ...x, ...p })));
  const tiers = v.transcribeTiers;
  const setTier = (i: number, p: Partial<{ rank: string; min: number }>) => set({ transcribeTiers: tiers.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const dup = new Set(tiers.map((t) => t.rank).filter((r, i, a) => a.indexOf(r) !== i));
  const save = async (): Promise<boolean> => {
    if (dup.size) {
      setMsg({ tone: "danger", text: "有兩級選了同一個獎銜，請改成不同的獎銜再儲存。" });
      return false;
    }
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ...v, transcribeTiers: [...tiers].sort((a, b) => idx(a.rank) - idx(b.rank)) } });
      reload();
      setMsg({ tone: "success", text: "已儲存。會員每天的逐字稿分鐘數馬上照新設定。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => (setV(pick()), setTouched(false));
  useUnsavedPrompt({ dirty, save, discard });

  // 特殊會員
  const ov = useApi<{ overrides: TranscribeOverride[] }>("/admin/transcribe/overrides");
  const [picking, setPicking] = useState(false);
  const [edit, setEdit] = useState<{ sub: string; name: string; extraMin: number } | null>(null);
  const [ovBusy, setOvBusy] = useState(false);
  const saveOv = async (o: { sub: string; name: string; extraMin: number | null }) => {
    setOvBusy(true);
    try {
      await api("PUT", "/admin/transcribe/override", o);
      ov.reload();
      setEdit(null);
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setOvBusy(false);
    }
  };

  if (!canUseSuperPage(member, "admin/transcribe-quota")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const nextRank = () => {
    const top = Math.max(-1, ...tiers.map((t) => idx(t.rank)));
    return list[Math.min(list.length - 1, top + 1)]?.code ?? "Platinum";
  };
  const rankOptions = list.map((r) => ({ key: r.code, label: `${r.name}以上` }));
  const sorted = [...tiers].sort((a, b) => idx(a.rank) - idx(b.rank));
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text="上傳者每天可以轉的分鐘數＝依獎銜的分鐘數＋年資等級 × 每年加碼＋特殊會員加碼。每天台灣時間 0 點重新計算；當天用完，還沒轉完的隔天自動接著做。獎銜沒有對應任何一級＝不能使用（特殊會員除外）。" />
      <Section title="用 Claude 整理文字">
        <Card>
          <Check label="逐字稿轉好後，再請 Claude 改錯字、補標點、分段" value={v.transcribePolish} onChange={(on) => set({ transcribePolish: on })} />
          <AppText variant="caption" tone="muted">會用到 Claude 額度，而且只有「AI 中心」是 Claude 模式時才有作用。關掉並儲存後，所有逐字稿馬上改回顯示 AI 原始聽寫的文字；再打開又會顯示整理過的版本。</AppText>
        </Card>
      </Section>
      <Section title="目前的設定（預覽）">
        <Card style={{ gap: space.sm }}>
          <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
            {sorted.map((t, i) => (
              <View key={`${t.rank}-${i}`} style={{ flexDirection: "row", alignItems: "center", minHeight: 40, paddingHorizontal: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, backgroundColor: i % 2 ? c.surface : c.accentSoft }}>
                <AppText style={{ flex: 1 }} numberOfLines={1}>{rankName(t.rank)}以上</AppText>
                <AppText style={{ fontWeight: "800", color: c.accentText }}>每天 {t.min} 分鐘</AppText>
              </View>
            ))}
          </View>
          <AppText tone="muted">年資每多一年（等級 +1）再加 {v.transcribeYearMin} 分鐘。</AppText>
        </Card>
      </Section>
      <Section title="年資加碼">
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <AppText style={{ flex: 1 }}>每多一年（等級 +1）每天多加</AppText>
            <MinInput label="每多一年加幾分鐘" value={v.transcribeYearMin} max={60} onChange={(n) => set({ transcribeYearMin: n })} />
          </View>
          <AppText variant="caption" tone="muted">例：等級 5 的會員每天多 {5 * v.transcribeYearMin} 分鐘。獎銜還不能使用的會員不會因為年資而開通。</AppText>
        </Card>
      </Section>
      <Section title="各獎銜每天的分鐘數">
        <Card>
          <NoticeBox text="會員的獎銜達到哪一級，就用那一級的分鐘數（取達到的最高一級）。儲存時自動依獎銜高低排好。" />
          {tiers.map((t, i) => (
            <View key={i} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.sm }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Select label={`第 ${i + 1} 級`} value={t.rank} options={rankOptions} onChange={(k) => setTier(i, { rank: k })} />
                </View>
                <MinInput label={`第 ${i + 1} 級每天幾分鐘`} value={t.min} onChange={(n) => setTier(i, { min: n })} />
                <Pressable accessibilityRole="button" accessibilityLabel={`移除第 ${i + 1} 級`} onPress={() => set({ transcribeTiers: tiers.filter((_, n) => n !== i) })} style={{ width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="trash-outline" size={22} color={c.danger} />
                </Pressable>
              </View>
              {dup.has(t.rank) ? <AppText style={{ color: c.danger }}>這個獎銜已經有另一級了</AppText> : null}
            </View>
          ))}
          <Button variant="secondary" label="＋ 新增一級獎銜" disabled={tiers.length >= TRANSCRIBE_TIER_MAX} onPress={() => set({ transcribeTiers: [...tiers, { rank: nextRank(), min: (tiers[tiers.length - 1]?.min ?? 0) + 5 }] })} />
        </Card>
      </Section>
      <Section title="特殊會員加碼">
        <Card>
          <NoticeBox text="指定某位會員每天多幾分鐘；填 0＝無限量使用。這裡每一位按儲存就生效。寰宇創辦人固定無限量。" />
          {(ov.data?.overrides ?? []).map((o) => (
            <View key={o.sub} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingLeft: space.md, minHeight: 56 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`修改${o.name}的加碼`} onPress={() => setEdit({ sub: o.sub, name: o.name, extraMin: o.extraMin })} style={{ flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center" }}>
                <AppText numberOfLines={1} style={{ fontWeight: "700" }}>{o.name || o.sub}</AppText>
                <AppText variant="caption" style={{ color: c.accentText }}>{o.extraMin === 0 ? "無限量使用" : `每天多 ${o.extraMin} 分鐘`}</AppText>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`把${o.name}從名單拿掉`} disabled={ovBusy} onPress={() => void saveOv({ sub: o.sub, name: o.name, extraMin: null })} style={{ width: minTouch, height: 56, alignItems: "center", justifyContent: "center" }}>
                <Icon name="trash-outline" size={22} color={c.danger} />
              </Pressable>
            </View>
          ))}
          {ov.data && !ov.data.overrides.length ? <AppText tone="muted">還沒有特殊會員。</AppText> : null}
          <Button variant="secondary" label="＋ 新增特殊會員" icon="person-add-outline" onPress={() => setPicking(true)} />
        </Card>
      </Section>
      {picking ? <MemberPicker title="選一位會員" onClose={() => setPicking(false)} onPick={(p: PickedPerson) => (setPicking(false), setEdit({ sub: p.memberId, name: p.legalName || p.name, extraMin: 0 }))} /> : null}
      {edit ? (
        <EditSheet title={`${edit.name}的逐字稿加碼`} dirty onClose={() => setEdit(null)} onSave={() => void saveOv(edit)} busy={ovBusy}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <AppText style={{ flex: 1 }}>每天多加（0＝無限量使用）</AppText>
            <MinInput label="每天多加幾分鐘" value={edit.extraMin} onChange={(n) => setEdit({ ...edit, extraMin: n })} />
          </View>
          <AppText tone="muted">{edit.extraMin === 0 ? "目前設定：無限量使用" : `目前設定：在原本的分鐘數之外，每天再多 ${edit.extraMin} 分鐘`}</AppText>
        </EditSheet>
      ) : null}
    </Screen>
  );
}
