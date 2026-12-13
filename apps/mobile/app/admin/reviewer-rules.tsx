import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api, type ReviewerRuleKind, type ReviewerRules } from "@/api/client";
import { MemberPicker, type PickedPerson } from "@/features/assist/member-picker";
import { NameMergeReview } from "@/features/assist/name-merge-review";
import { SuggestList, useSuggestions } from "@/features/admin/suggest-input";
import { confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Field, LoadingView, NoticeBox, Screen, SegmentTabs, Select } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const KINDS: { key: ReviewerRuleKind; label: string; short: string; what: string }[] = [
  { key: "center", label: "相同中心", short: "中心", what: "中心" },
  { key: "after_meeting_group", label: "相同會後會小組", short: "會後會", what: "會後會小組白金領導人" },
  { key: "upline_platinum", label: "相同上手白金", short: "上手白金", what: "上手白金" },
  { key: "upline_diamond", label: "相同上手鑽石", short: "上手鑽石", what: "上手鑽石" },
];

/**
 * 設定 › 審核人員（杜杜龍 2026-12-13：取代「審核群組」，把類似功能整合成簡單的操作）。
 * 四個分頁＝四種組別：學員的中心、會後會小組白金領導人、上手白金、上手鑽石和某一組一樣，他的報名就由那一組的審核人員審核（可以多位）。
 * 每一組一張卡片：上面是組名（中心名稱或領導人名字），下面是審核人員，按「＋加審核人員」選人、按人名旁的 ✕ 移除；每個動作按下就儲存。
 * 學員的上手、會後會資料不存在行動大學，每次即時向會員中心讀；名字比對不分大小寫、全半形與空白，合併過的寫法也算同一人。
 * 上手／會後會分頁上方「可能是同一個人」（杜杜龍 2026-12-13 選 C）：系統自動找錯字、一對一確認合併。
 */
export default function ReviewerRulesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/reviewer-rules");
  const { data, error, loading, reload } = useApi<ReviewerRules>(ok ? "/admin/reviewer-rules" : null);
  const [kind, setKind] = useState<ReviewerRuleKind>("center");
  const [adding, setAdding] = useState<{ value: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen header={false}>{loading ? <LoadingView /> : null}</Screen>;
  const meta = KINDS.find((k) => k.key === kind)!;
  const groups = data.groups.filter((g) => g.kind === kind);
  const post = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await api("POST", "/admin/reviewer-rules", body);
      flashText(done);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (value: string, sub: string, name: string) => {
    if (!(await confirmDanger("移除審核人員", `確定把「${name || "這位會員"}」從「${value}」移除？移除後他就不能審核這一組學員的報名。`, "移除"))) return;
    await post({ kind, value, memberSub: sub, remove: true }, "已移除");
  };
  const pick = (p: PickedPerson) => {
    const value = adding!.value;
    setAdding(null);
    void post({ kind, value, memberSub: p.memberId, memberName: p.legalName || p.name }, `已加入 ${p.legalName || p.name}`);
  };
  return (
    <Screen header={false}>
      <SegmentTabs options={KINDS.map((k) => ({ key: k.key, label: k.short }))} value={kind} onChange={setKind} />
      <NoticeBox text={`學員的${meta.what}和下面某一組一樣，他報名「有原價」或「指定邀請制」的課程時，就由那一組的審核人員審核並收到通知。一組可以有多位審核人員；總部（超級管理員、秘書）一律可以審核。`} />
      {kind !== "center" ? <NameMergeReview type={kind} label={meta.what} /> : null}
      {kind !== "center" ? <Button variant="secondary" label="自己找、手動合併" sub="到「協助窗口 › 群組」勾選合併" icon="git-merge-outline" onPress={() => router.push("/admin/assist?tab=groups")} fullWidth /> : null}
      <Button label={`＋新增一組（${meta.label}）`} icon="add-circle-outline" onPress={() => setCreating(true)} disabled={busy} fullWidth />
      {groups.length ? null : <EmptyState icon="people-outline" title={`還沒有設定「${meta.label}」的審核人員`} body="按上面的按鈕新增一組。" />}
      {groups.map((g) => (
        <Card key={g.value} style={{ gap: space.sm }}>
          <AppText variant="headline">{g.value}</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
            {g.reviewers.map((r) => (
              <View key={r.sub} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: space.sm, borderRadius: radius.pill, borderWidth: 1.5, borderColor: c.accent, backgroundColor: c.accentSoft }}>
                <AppText variant="callout" style={{ fontWeight: "700", color: c.accentText }}>
                  {r.name || "（未命名）"}
                </AppText>
                <Pressable accessibilityRole="button" accessibilityLabel={`移除審核人員 ${r.name}`} disabled={busy} onPress={() => void remove(g.value, r.sub, r.name)} hitSlop={6} style={({ pressed }) => [{ width: minTouch - 8, height: minTouch - 8, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.6 }]}>
                  <Ionicons name="close-circle" size={22} color={c.danger} />
                </Pressable>
              </View>
            ))}
          </View>
          <Button variant="secondary" label="＋加審核人員" icon="person-add-outline" disabled={busy} onPress={() => setAdding({ value: g.value })} fullWidth />
        </Card>
      ))}
      {adding ? <MemberPicker title={`選「${adding.value}」的審核人員`} onClose={() => setAdding(null)} onPick={pick} /> : null}
      {creating ? <NewGroupSheet kind={kind} what={meta.what} onClose={() => setCreating(false)} onDone={reload} /> : null}
    </Screen>
  );
}

/** 新增一組：先選中心（或打領導人名字，會跳出建議），再選第一位審核人員。 */
function NewGroupSheet({ kind, what, onClose, onDone }: { kind: ReviewerRuleKind; what: string; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState("");
  const [person, setPerson] = useState<PickedPerson | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const centers = useApi<string[]>(kind === "center" ? "/centers" : null);
  const sug = useSuggestions(value, kind === "center" ? "education_system" : kind, kind !== "center" && !!value.trim());
  const save = async () => {
    if (!value.trim()) return setErr(kind === "center" ? "請選擇中心" : `請輸入${what}的名字`);
    if (!person) return setErr("請選擇審核人員");
    setBusy(true);
    setErr(null);
    try {
      await api("POST", "/admin/reviewer-rules", { kind, value: value.trim(), memberSub: person.memberId, memberName: person.legalName || person.name });
      flashText("已新增");
      onDone();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={`新增一組：${what}`} onClose={onClose} onSave={save} busy={busy} error={err} dirty={!!value || !!person}>
      {kind === "center" ? (
        <Select label="中心" value={value} placeholder="請選擇中心" options={(centers.data ?? []).map((x) => ({ key: x, label: x }))} onChange={setValue} />
      ) : (
        <>
          <Field label={`${what}的名字`} value={value} onChange={setValue} />
          {sug.length ? <SuggestList list={sug} q={value} onPick={setValue} /> : null}
        </>
      )}
      <AppText variant="callout" tone="muted">
        審核人員：{person ? person.legalName || person.name : "還沒選"}
      </AppText>
      <Button variant="secondary" label={person ? "換一位審核人員" : "選審核人員"} icon="person-add-outline" onPress={() => setPicking(true)} fullWidth />
      {picking ? <MemberPicker title="選審核人員" onClose={() => setPicking(false)} onPick={(p) => (setPerson(p), setPicking(false))} /> : null}
    </EditSheet>
  );
}
