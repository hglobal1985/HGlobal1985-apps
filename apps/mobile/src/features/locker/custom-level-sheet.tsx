import { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, cleanLockerRule, LOCKER_RULE_MAX_CENTERS, LOCKER_RULE_MAX_PEOPLE, type LockerRule, type Rank } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Check, Icon, LoadingLadybug, NoticeBox, Select } from "@/ui";

type Found = { sub: string; name: string };

/**
 * 「誰看得到」的「自訂」（杜杜龍 2026-12-17；只有網頁／App 有，LINE 不提供）：
 * 所有會員／某獎銜以上／指定中心／指定會員，符合任何一項的人就看得到；都沒選＝只有自己。
 * loadFrom＝讀目前已經存的條件（"item=編號" 或 "folder=編號"），沒給＝從空白開始。
 */
export function CustomLevelSheet({ title, loadFrom, onClose, onSave }: { title: string; loadFrom?: string; onClose: () => void; onSave: (rule: LockerRule) => void }) {
  const [rule, setRule] = useState<LockerRule>({});
  const [first, setFirst] = useState("{}");
  const [loading, setLoading] = useState(!!loadFrom);
  useEffect(() => {
    if (!loadFrom) return;
    let alive = true;
    api<{ rule: LockerRule }>("GET", `/locker/level-rule?${loadFrom}`)
      .then((r) => alive && (setRule(cleanLockerRule(r.rule)), setFirst(JSON.stringify(cleanLockerRule(r.rule)))))
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [loadFrom]);
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => (onClose(), onSave(rule))} dirty={JSON.stringify(rule) !== first} saveLabel="儲存">
      {loading ? <LoadingLadybug /> : null}
      <CustomRuleFields rule={rule} onChange={setRule} />
    </EditSheet>
  );
}

/** 自訂條件的欄位（「誰看得到」面板裡原地展開、檔案總管的自訂面板共用）。 */
export function CustomRuleFields({ rule, onChange }: { rule: LockerRule; onChange: (rule: LockerRule) => void }) {
  const { c } = useTheme();
  const ranks = useApi<Rank[]>("/ranks");
  const centers = useApi<string[]>("/centers");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [finding, setFinding] = useState(false);
  // 用姓名找會員：打字停 0.4 秒才找
  useEffect(() => {
    const word = q.trim();
    if (!word) return void setFound([]);
    let alive = true;
    setFinding(true);
    const t = setTimeout(() => {
      api<{ members: Found[] }>("GET", `/locker/member-search?q=${encodeURIComponent(word.slice(0, 30))}`)
        .then((r) => alive && setFound(r.members))
        .catch(() => alive && setFound([]))
        .finally(() => alive && setFinding(false));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  const set = (patch: Partial<LockerRule>) => onChange(cleanLockerRule({ ...rule, ...patch }));
  const picked = rule.centers ?? [];
  const people = rule.people ?? [];
  const rankOptions = [{ key: "", label: "不限獎銜（不用這一項）" }, ...(ranks.data ?? []).filter((r) => r.code !== "none").map((r) => ({ key: r.code, label: `${r.name}以上` }))];
  const centerOptions = (centers.data ?? []).filter((x) => !picked.includes(x)).map((x) => ({ key: x, label: x }));
  const chip = (key: string, label: string, onRemove: () => void) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={`移除${label}`} onPress={onRemove} style={{ flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.accent, backgroundColor: c.surface }}>
      <AppText numberOfLines={1} style={{ flexShrink: 1 }}>{label}</AppText>
      <Icon name="close" size={18} color={c.textMuted} />
    </Pressable>
  );
  return (
    <View style={{ gap: space.md }}>
      <NoticeBox text="符合下面任何一項的人就看得到（都要先登入）；全部都沒選＝只有自己看得到。" />
      <Check label="所有寰宇行動大學會員（登入就看得到）" value={!!rule.members} onChange={(v) => set({ members: v })} />
      <Check label="和我相同中心的會員" value={!!rule.sameCenter} onChange={(v) => set({ sameCenter: v })} />
      <Check label="和我相同會後會小組的會員" value={!!rule.sameAmg} onChange={(v) => set({ sameAmg: v })} />
      <View style={{ gap: space.xs }}>
        <AppText variant="caption" tone="muted">獎銜</AppText>
        <Select label="獎銜" value={rule.minRank ?? ""} options={rankOptions} onChange={(k) => set({ minRank: k })} placeholder="不限獎銜（不用這一項）" />
      </View>
      <View style={{ gap: space.xs }}>
        <AppText variant="caption" tone="muted">中心（可以加好幾個）</AppText>
        {picked.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>{picked.map((x) => chip(x, x, () => set({ centers: picked.filter((y) => y !== x) })))}</View> : null}
        {picked.length < LOCKER_RULE_MAX_CENTERS ? <Select label="加入中心" value="" options={centerOptions} onChange={(k) => k && set({ centers: [...picked, k] })} placeholder="＋ 加入中心" /> : null}
      </View>
      <View style={{ gap: space.xs }}>
        <AppText variant="caption" tone="muted">特定會員（可以加好幾位）</AppText>
        {people.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>{people.map((p) => chip(p.sub, p.name || "會員", () => set({ people: people.filter((y) => y.sub !== p.sub) })))}</View> : null}
        {people.length < LOCKER_RULE_MAX_PEOPLE ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: space.md }}>
            <Icon name="search" size={20} color={c.textMuted} />
            <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} placeholder="輸入姓名找會員" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="輸入姓名找會員" style={[type.body, { flex: 1, minWidth: 0, minHeight: minTouch, color: c.text }]} />
          </View>
        ) : null}
        {finding ? <LoadingLadybug /> : null}
        {found.filter((m) => !people.some((p) => p.sub === m.sub)).map((m) => (
          <Pressable key={m.sub} accessibilityRole="button" accessibilityLabel={`加入${m.name}`} onPress={() => (set({ people: [...people, { sub: m.sub, name: m.name }] }), setQ(""))} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md, borderColor: c.border, backgroundColor: c.surface }}>
            <Icon name="person-add-outline" size={20} color={c.accent} />
            <AppText numberOfLines={1} style={{ flex: 1 }}>{m.name}</AppText>
          </Pressable>
        ))}
        {q.trim() && !finding && !found.length ? <AppText variant="caption" tone="muted">找不到這個名字（對方要先登入用過行動大學）</AppText> : null}
      </View>
    </View>
  );
}
