import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { DEFAULT_CONTENT_GATE, GATE_GUEST_TEXT, GATE_MEMBER_TEXT, HQ_UNIT, ZONES, api, type ContentGate } from "@/api/client";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, Screen, Section, SettingsFooter, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

type ListKey = "hosts" | "series";
const LIST_TITLE: Record<ListKey, string> = { hosts: "主辦單位", series: "系列" };

/**
 * 設定 › 非寰宇可瀏覽內容（杜杜龍 2026-12-16，超級管理員）：全站最優先的瀏覽權限，分成「寰宇」與「非寰宇」。
 * 訪客與不是寰宇夥伴的會員，只能播放／下載／放大看這裡勾選的內容；其他內容看得到標題、清單與課程頁，但鎖住並寫原因。
 * 規則說明在最上面（只能看），下面可以改：總開關、主辦單位、專區、系列、中心大圖。
 */
export default function ContentGateScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const isSuper = canUseSuperPage(member, "admin/content-gate");
  const { config, reload } = useUiConfig();
  const centers = useApi<string[]>(isSuper ? "/centers" : null);
  const seriesList = useApi<string[]>(isSuper ? "/admin/series" : null);
  const [draft, setDraft] = useState<ContentGate | null>(null);
  const [pick, setPick] = useState<ListKey | null>(null);
  const [busy, setBusy] = useState(false);
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  useUnsavedPrompt({ dirty: draft !== null, save: () => saveRef.current(), discard: () => setDraft(null) });
  if (!isSuper) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  const cur = draft ?? config.app.contentGate ?? DEFAULT_CONTENT_GATE;
  const set = (patch: Partial<ContentGate>) => setDraft({ ...cur, ...patch });
  const save = async (): Promise<boolean> => {
    setBusy(true);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, contentGate: cur } });
      await reload();
      setDraft(null);
      flashText("已儲存非寰宇可瀏覽內容");
      return true;
    } catch (e) {
      flashText(e instanceof Error ? e.message : "儲存失敗");
      return false;
    } finally {
      setBusy(false);
    }
  };
  saveRef.current = save;
  const choices = (k: ListKey): string[] => {
    const all = k === "hosts" ? ["安麗公司", HQ_UNIT, ...(centers.data ?? [])] : (seriesList.data ?? []);
    return [...new Set(all)].filter((x) => x && !cur[k].includes(x));
  };
  const listBlock = (k: ListKey, hint: string) => (
    <Card style={{ gap: space.sm }}>
      <AppText variant="callout" tone="muted">{hint}</AppText>
      {cur[k].length === 0 ? <AppText variant="callout" tone="muted">（還沒有）</AppText> : null}
      {cur[k].map((x) => (
        <View key={x} style={[styles.row, { borderTopColor: c.border }]}>
          <Ionicons name="checkmark-circle" size={20} color={c.accent} />
          <AppText variant="body" style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>
            {x}
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={`移除${x}`} hitSlop={10} disabled={!cur.on} onPress={() => set({ [k]: cur[k].filter((y) => y !== x) } as Partial<ContentGate>)}>
            <Ionicons name="trash-outline" size={22} color={cur.on ? c.danger : c.textMuted} />
          </Pressable>
        </View>
      ))}
      <Button variant="secondary" label={`新增${LIST_TITLE[k]}`} icon="add" disabled={!cur.on} onPress={() => setPick(k)} fullWidth />
    </Card>
  );
  return (
    <Screen header={false} footer={<SettingsFooter dirty={draft !== null} saving={busy} onSave={() => void save()} onDiscard={() => setDraft(null)} />}>
      <Section fold title="規則說明">
        <Card style={{ gap: space.xs }}>
          {[
            "全站最優先的瀏覽權限，分成兩種：寰宇夥伴、非寰宇（訪客與不是寰宇夥伴的會員）。",
            "非寰宇只能播放、下載、放大看下面勾選的內容（符合任一項就可以）。",
            "可以看的內容，仍要照課程自己的獎銜與報名規則（例如限白金以上的課程）。",
            "其他內容一樣看得到標題、清單，也能進課程頁，但不能播放、下載或點開大圖，並顯示原因：",
            `・訪客：「${GATE_GUEST_TEXT}」`,
            `・已登入但不是寰宇夥伴：「${GATE_MEMBER_TEXT}」`,
            "超級管理員、寰宇夥伴、課程管理者、本人分享的課不受限制。",
          ].map((t) => (
            <AppText key={t} variant="callout">
              {t}
            </AppText>
          ))}
        </Card>
      </Section>
      <Section fold title="總開關">
        <Card>
          <Check label="開啟非寰宇限制（關掉＝所有人照原本的規則）" value={cur.on} onChange={(v) => set({ on: v })} />
        </Card>
      </Section>
      <Section fold title="主辦單位">{listBlock("hosts", "主辦單位是這些的內容，非寰宇可以使用。")}</Section>
      <Section fold title="專區">
        <Card style={{ gap: space.xs }}>
          <AppText variant="callout" tone="muted">放在這些專區的內容，非寰宇可以使用。</AppText>
          {ZONES.map((z) => (
            <Check key={z.id} label={z.label} disabled={!cur.on} value={cur.zones.includes(z.id)} onChange={(v) => set({ zones: v ? [...cur.zones, z.id] : cur.zones.filter((x) => x !== z.id) })} />
          ))}
        </Card>
      </Section>
      <Section fold title="系列">{listBlock("series", "這些系列的全部課程，非寰宇可以使用。")}</Section>
      <Section fold title="中心大圖">
        <Card style={{ gap: space.xs }}>
          <Check label="非寰宇不能點開中心卡的課表、EDM、封面照片大圖" disabled value={false} onChange={() => undefined} />
          <AppText variant="caption" tone="muted">已取消（杜杜龍 2026-12-20）：中心的課表、EDM、封面照片，訪客與所有會員都能自由放大瀏覽。課程的播放、獎銜與報名限制照舊。</AppText>
        </Card>
      </Section>
      {pick ? (
        <BottomSheet onClose={() => setPick(null)}>
          <View style={{ gap: space.sm, paddingBottom: space.sm }}>
            <AppText variant="headline">{`新增${LIST_TITLE[pick]}`}</AppText>
            <SheetScroll>
              {choices(pick).length === 0 ? <AppText variant="callout" tone="muted">沒有可以再新增的{LIST_TITLE[pick]}</AppText> : null}
              {choices(pick).map((x) => (
                <SheetRow key={x} title={x} chevron={false} onPress={() => (set({ [pick]: [...cur[pick], x] } as Partial<ContentGate>), setPick(null))} />
              ))}
            </SheetScroll>
            <Button variant="cancel" label="關閉" onPress={() => setPick(null)} fullWidth />
          </View>
        </BottomSheet>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth },
});
