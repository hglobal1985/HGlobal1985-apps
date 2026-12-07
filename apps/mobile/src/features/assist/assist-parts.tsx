import { useState } from "react";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api, type AssistMember, type AssistMemberDetail, type AssistScopeType } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { SuggestField, useSuggestions } from "@/features/admin/suggest-input";
import { centerTitle } from "@/features/format";
import { PersonLine } from "@/features/people/person-line";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, DateSelect, Field, Icon, LoadingLadybug, NoticeBox, Select } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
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

/** 會員資料面板：基本資料（即時讀）＋「協助修改資料」。 */
export function AssistMemberSheet({ member, onClose, onChanged }: { member: AssistMember; onClose: () => void; onChanged: () => void }) {
  const d = useApi<AssistMemberDetail>(`/assist/member/${encodeURIComponent(member.memberId)}`);
  const [editing, setEditing] = useState(false);
  const m = d.data ?? member;
  const line = (label: string, value: string) => (
    <View key={label} style={{ gap: 2 }}>
      <AppText variant="caption" tone="muted">{label}</AppText>
      <AppText variant="body" style={{ fontWeight: "700" }}>{value || "（未填寫）"}</AppText>
    </View>
  );
  return (
    <>
      <BottomSheet onClose={onClose}>
        <AppText variant="title" style={{ fontWeight: "800" }}>會員資料</AppText>
        <PersonLine name={m.name} legalName={m.legalName} avatarUrl={m.avatarUrl} center={m.center} size={56} />
        {d.loading && !d.data ? <LoadingLadybug /> : null}
        {d.error ? <NoticeBox tone="danger" text={d.error} /> : null}
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: space.sm }}>
          {line("本名", m.legalName)}
          {line("獎銜", m.rankLabel)}
          {line("系統", m.system)}
          {line("中心", m.center ? centerTitle(m.center) : "")}
          {line("上手白金", m.uplinePlatinum)}
          {line("上手鑽石", m.uplineDiamond)}
          {line("會後會小組白金領導人", m.afterMeetingGroup)}
          {line("加入日期", m.joinDate.replaceAll("-", "/"))}
          {line("職稱", m.jobTitle.join("、"))}
          {line("加入會員中心", joinedText(m.joinedAt))}
        </ScrollView>
        {d.data ? <Button label="協助修改資料" icon="create-outline" onPress={() => setEditing(true)} fullWidth /> : null}
        <Button label="前往個人頁" icon="person-circle-outline" variant="secondary" onPress={() => { onClose(); router.push({ pathname: "/people", params: { sub: member.memberId } }); }} fullWidth />
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </BottomSheet>
      {editing && d.data ? (
        <AssistEditSheet
          detail={d.data}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            d.reload();
            onChanged();
          }}
        />
      ) : null}
    </>
  );
}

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

/** 代改面板：八個欄位，只送有改的；改完直接生效，中央會通知會員。 */
export function AssistEditSheet({ detail, onClose, onSaved }: { detail: AssistMemberDetail; onClose: () => void; onSaved: () => void }) {
  const centers = useApi<string[]>("/centers");
  const start = {
    rank: detail.rank,
    system: detail.system,
    center: detail.center,
    plat: detail.uplinePlatinum,
    diam: detail.uplineDiamond,
    amg: detail.afterMeetingGroup,
    join: detail.joinDate,
    title: detail.jobTitle.join("、"),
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
      await api("PUT", `/assist/member/${encodeURIComponent(detail.memberId)}`, body);
      flashText("已協助修改，會員會收到通知");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rankOpts = [{ key: "", label: "（未填）" }, ...detail.rankOptions.map((o) => ({ key: o.value, label: o.label }))];
  const centerOpts = [{ key: "", label: "（無）" }, ...[...new Set([...(centers.data ?? []), ...(detail.center ? [detail.center] : [])])].map((x) => ({ key: x, label: centerTitle(x) }))];
  return (
    <EditSheet title={`協助修改：${detail.legalName || detail.name || "會員"}`} onClose={onClose} onSave={save} dirty={keys.length > 0} busy={busy} error={error} saveLabel="儲存">
      <NoticeBox text="你代為修改的內容會直接生效、不用再審核，會員會收到通知。" />
      <Select label="獎銜" value={v.rank} options={rankOpts} onChange={set("rank")} />
      <Field label="系統" value={v.system} onChange={set("system")} placeholder="例如：寰宇" />
      <Select label="中心" value={v.center} options={centerOpts} onChange={set("center")} />
      <NameField label="上手白金" value={v.plat} onChange={set("plat")} pool="upline_platinum" />
      <NameField label="上手鑽石" value={v.diam} onChange={set("diam")} pool="upline_diamond" />
      <NameField label="會後會小組白金領導人" value={amgTerm ? "" : v.amg} onChange={set("amg")} pool="after_meeting_group" disabled={!!amgTerm} />
      <View style={{ flexDirection: "row", gap: space.lg }}>
        {AMG_TERMS.map((t) => (
          <TermCheck key={t} text={t} on={amgTerm === t} onToggle={() => set("amg")(amgTerm === t ? (start.amg && !AMG_TERMS.includes(start.amg) ? start.amg : v.plat) : t)} />
        ))}
      </View>
      <DateSelect label="加入日期" value={v.join} onChange={set("join")} />
      <Field label="職稱（多個用逗號或空白分開）" value={v.title} onChange={set("title")} placeholder="例如：講師、經理" />
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  sug: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden" },
  opt: { minHeight: 44, paddingHorizontal: space.md, justifyContent: "center" },
  check: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
});
