import { useState } from "react";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api, type AssistMember, type AssistScopeType } from "@/api/client";
import { yearsText } from "@/features/assist/assist-table";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { SuggestField, useSuggestions } from "@/features/admin/suggest-input";
import { centerTitle } from "@/features/format";
import { PersonLine } from "@/features/people/person-line";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, DateSelect, Field, Icon, Select } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 會員資料協助窗口共用元件（杜杜龍 2026-12-08；中央串接指令 2026-12-09.1，三、17）：會員資料面板、代改面板、範圍名稱。
 * 「我負責的會員」與「協助窗口管理」兩頁都用這裡；資料只即時向中央讀、不保存。誰能看、能改全由中央判斷，畫面不自己猜。
 */
export const SCOPE_LABEL: Record<AssistScopeType, string> = { center: "中心", upline_diamond: "上手鑽石", upline_platinum: "上手白金", after_meeting_group: "會後會小組白金領導人", member: "個別會員" };
export const scopeText = (s: { type: AssistScopeType; label: string }) => (s.type === "member" ? `個別會員：${s.label}` : `${SCOPE_LABEL[s.type]}：${s.type === "center" ? centerTitle(s.label) : s.label}`);
/** 加入中央的日期（只取年月日）。 */
export const joinedText = (iso: string | null) => (iso ? iso.slice(0, 10).replaceAll("-", "/") : "");
const AMG_TERMS = ["無", "不固定"];

/** 上手白金／上手鑽石／會後會小組白金領導人：自由輸入＋點進去就列出中央的會員名字與關聯詞。 */
function NameField({ label, value, onChange, pool, disabled }: { label: string; value: string; onChange: (v: string) => void; pool: "upline_platinum" | "upline_diamond" | "after_meeting_group"; disabled?: boolean }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  const list = useSuggestions(value, pool, focus && !disabled, true).filter((x) => !AMG_TERMS.includes(x.trim()));
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout" tone="muted">{label}</AppText>
      <SuggestField value={disabled ? "" : value} editable={!disabled} onChange={onChange} onFocusChange={setFocus} accessibilityLabel={label} />
      {focus && list.length ? (
        <View style={[styles.sug, { borderColor: c.accentText, backgroundColor: c.surface }]}>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
            {list.map((x) => (
              <Pressable key={x} onPress={() => (onChange(x), setFocus(false))} accessibilityRole="button" accessibilityLabel={`選用 ${x}`} style={styles.opt}>
                <AppText numberOfLines={1}>{x}</AppText>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** 小勾選（無／不固定）。 */
function TermCheck({ text, on, onToggle }: { text: string; on: boolean; onToggle: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={text} style={styles.check}>
      <Icon name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.accentText : c.textMuted} />
      <AppText style={{ fontWeight: "700" }}>{text}</AppText>
    </Pressable>
  );
}

/** 兩欄並排（C 款）。 */
function Two({ children }: { children: [React.ReactNode, React.ReactNode] }) {
  return (
    <View style={{ flexDirection: "row", gap: space.sm, alignItems: "flex-start" }}>
      <View style={{ flex: 1, minWidth: 0 }}>{children[0]}</View>
      <View style={{ flex: 1, minWidth: 0 }}>{children[1]}</View>
    </View>
  );
}

/**
 * 協助修改面板（杜杜龍 2026-12-07 選 C 款）：上方會員資訊卡（頭像、姓名、獎銜・年資・中心），欄位兩欄並排；
 * 八個欄位只送有改的，改完直接生效（不用再審核），中央會通知會員。點表格的一列直接打開這裡。
 */
export function AssistEditSheet({ member, rankOptions, onClose, onSaved }: { member: AssistMember; rankOptions: { value: string; label: string }[]; onClose: () => void; onSaved: () => void }) {
  const { c } = useTheme();
  const centers = useApi<string[]>("/centers");
  const start = {
    rank: member.rank,
    system: member.system,
    center: member.center,
    plat: member.uplinePlatinum,
    diam: member.uplineDiamond,
    amg: member.afterMeetingGroup,
    join: member.joinDate,
    title: member.jobTitle.join("、"),
  };
  const [v, setV] = useState(start);
  const set = (k: keyof typeof start) => (x: string) => setV((s) => ({ ...s, [k]: x }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = (Object.keys(start) as (keyof typeof start)[]).filter((k) => v[k].trim() !== start[k].trim());
  const amgTerm = AMG_TERMS.includes(v.amg.trim()) ? v.amg.trim() : null;
  const save = async () => {
    const body: Record<string, unknown> = {};
    for (const k of keys) {
      const x = v[k].trim();
      if (k === "rank") body.rank = x || null;
      if (k === "system") body.education_system = x || null;
      if (k === "center") body.education_center = x || null;
      if (k === "plat") body.upline_platinum = x || null;
      if (k === "diam") body.upline_diamond = x || null;
      if (k === "amg") body.after_meeting_group = x || null;
      if (k === "join") body.join_date = x || null;
      if (k === "title") body.job_title = x.split(/[,，、\s]+/).map((t) => t.trim()).filter(Boolean);
    }
    setBusy(true);
    setError(null);
    try {
      await api("PUT", `/assist/member/${encodeURIComponent(member.memberId)}`, body);
      flashText("已協助修改，會員會收到通知");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rankOpts = [{ key: "", label: "（未填）" }, ...rankOptions.map((o) => ({ key: o.value, label: o.label })), ...(member.rank && !rankOptions.some((o) => o.value === member.rank) ? [{ key: member.rank, label: member.rankLabel }] : [])];
  const centerOpts = [{ key: "", label: "（無）" }, ...[...new Set([...(centers.data ?? []), ...(member.center ? [member.center] : [])])].map((x) => ({ key: x, label: centerTitle(x) }))];
  const sub = [member.rankLabel, yearsText(member.joinDate), member.center ? centerTitle(member.center) : ""].filter(Boolean).join("・");
  return (
    <EditSheet title="協助修改" onClose={onClose} onSave={save} dirty={keys.length > 0} busy={busy} error={error} saveLabel="儲存">
      <View style={[styles.card, { borderColor: c.border, backgroundColor: c.surface }]}>
        <PersonLine name={member.name} legalName={member.legalName} avatarUrl={member.avatarUrl} size={52} extra={sub ? <AppText variant="caption" tone="muted" numberOfLines={2}>{sub}</AppText> : null} />
        <Pressable onPress={() => { onClose(); router.push({ pathname: "/people", params: { sub: member.memberId } }); }} accessibilityRole="button" accessibilityLabel="前往個人頁" style={styles.link}>
          <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>個人頁 ›</AppText>
        </Pressable>
      </View>
      <AppText variant="caption" tone="muted">修改後直接生效、不用再審核，會員會收到通知。</AppText>
      <Two>{[<Select key="r" label="獎銜" value={v.rank} options={rankOpts} onChange={set("rank")} />, <Select key="c" label="中心" value={v.center} options={centerOpts} onChange={set("center")} />]}</Two>
      <Two>{[<Field key="s" label="系統" value={v.system} onChange={set("system")} placeholder="例如：寰宇" />, <Field key="t" label="頭銜" value={v.title} onChange={set("title")} placeholder="講師、經理" />]}</Two>
      <Two>{[<NameField key="p" label="上手白金" value={v.plat} onChange={set("plat")} pool="upline_platinum" />, <NameField key="d" label="上手鑽石" value={v.diam} onChange={set("diam")} pool="upline_diamond" />]}</Two>
      <NameField label="會後會小組白金領導人" value={amgTerm ? "" : v.amg} onChange={set("amg")} pool="after_meeting_group" disabled={!!amgTerm} />
      <View style={{ flexDirection: "row", gap: space.lg, marginTop: -space.sm }}>
        {AMG_TERMS.map((t) => (
          <TermCheck key={t} text={t} on={amgTerm === t} onToggle={() => set("amg")(amgTerm === t ? (start.amg && !AMG_TERMS.includes(start.amg) ? start.amg : v.plat) : t)} />
        ))}
      </View>
      <DateSelect label="加入日期" value={v.join} onChange={set("join")} />
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  sug: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden" },
  opt: { minHeight: 44, paddingHorizontal: space.md, justifyContent: "center" },
  check: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  card: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  link: { minHeight: 44, justifyContent: "center", paddingLeft: space.sm },
});
