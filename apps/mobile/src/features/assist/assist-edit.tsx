import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { api, type AssistMember } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { SuggestField, useSuggestions } from "@/features/admin/suggest-input";
import { centerTitle } from "@/features/format";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

/**
 * 協助修改面板（杜杜龍 2026-12-07：C 款兩欄，且**整個面板一頁塞完、不可上下捲動**，靠排版與間距而不是縮小字）：
 * - 欄位名稱放進框內左上角（不另佔一行）；框與框之間 8 像素。
 * - 上方會員卡只有兩行（姓名＋「協助修改・直接生效、會通知會員」），右邊「個人頁 ›」；不另外放大標題。
 * - 排列：獎銜｜中心、上手白金｜上手鑽石、會後會小組白金領導人（框內右邊就是「無／不固定」勾選）、系統｜頭銜、加入日期 年｜月｜日。
 * - 只送有改的欄位；改完直接生效（不用再審核），中央會通知會員。
 */
const AMG_TERMS = ["無", "不固定"];
const BOX_H = 54;
type Opt = { key: string; label: string; danger?: boolean };

/** 框內左上角的小欄名＋內容。 */
function Box({ label, children, onPress, accessibilityLabel, flex = 1 }: { label: string; children: ReactNode; onPress?: () => void; accessibilityLabel?: string; flex?: number }) {
  const { c } = useTheme();
  const body = (
    <>
      <Text numberOfLines={1} style={[styles.lbl, { color: c.textMuted }]}>
        {label}
      </Text>
      <View style={styles.boxBody}>{children}</View>
    </>
  );
  const st = [styles.box, { flex, borderColor: c.border, backgroundColor: c.surface }];
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={st}>
      {body}
    </Pressable>
  ) : (
    <View style={st}>{body}</View>
  );
}

/** 下拉選擇（點框開上拉清單）。 */
function PickBox({ label, value, options, onChange, flex }: { label: string; value: string; options: Opt[]; onChange: (v: string) => void; flex?: number }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.key === value);
  return (
    <>
      <Box label={label} flex={flex} onPress={() => setOpen(true)} accessibilityLabel={`${label}：${cur?.label ?? "未選"}`}>
        <Text numberOfLines={1} style={[type.body, { flex: 1, color: cur && value ? (cur.danger ? c.danger : c.text) : c.textMuted }]}>
          {cur && value ? cur.label : "（未填）"}
        </Text>
        <Icon name="chevron-down" size={18} color={c.textMuted} />
      </Box>
      {open ? (
        <BottomSheet onClose={() => setOpen(false)}>
          <AppText variant="headline">{label}</AppText>
          <SheetScroll>
            {options.map((o) => {
              const on = o.key === value;
              return (
                <Pressable key={o.key || "_"} onPress={() => (setOpen(false), onChange(o.key))} accessibilityRole="menuitem" accessibilityState={{ selected: on }} style={[styles.item, { borderBottomColor: c.border, backgroundColor: on ? c.accentSoft : "transparent" }]}>
                  <AppText style={{ flex: 1, fontWeight: on ? "700" : "400", color: o.danger ? c.danger : on ? c.accentText : c.text }}>{o.label}</AppText>
                  {on ? <Icon name="checkmark" size={22} color={c.accentText} /> : null}
                </Pressable>
              );
            })}
          </SheetScroll>
          <Button variant="cancel" label="關閉" onPress={() => setOpen(false)} fullWidth />
        </BottomSheet>
      ) : null}
    </>
  );
}

/** 文字輸入框。 */
function TextBox({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { c } = useTheme();
  return (
    <Box label={label}>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.textMuted} accessibilityLabel={label} autoCapitalize="none" style={[type.body, styles.input, { color: c.text }]} />
    </Box>
  );
}

type Pool = "upline_platinum" | "upline_diamond" | "after_meeting_group";
/** 上手白金／上手鑽石／會後會小組白金領導人：可自由輸入；點進去時，面板在這一排下方列出中央的名字建議（框本身高度不變）。 */
function NameBox({ label, value, onChange, disabled, right, onFocusChange }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; right?: ReactNode; onFocusChange: (f: boolean) => void }) {
  return (
    <Box label={label}>
      <SuggestField
        value={disabled ? "" : value}
        editable={!disabled}
        onChange={onChange}
        onFocusChange={onFocusChange}
        accessibilityLabel={label}
        placeholder={disabled ? "" : "（未填）"}
        inputStyle={[styles.input, { borderWidth: 0, minHeight: 0, paddingHorizontal: 0, backgroundColor: "transparent" }]}
      />
      {right}
    </Box>
  );
}

/** 名字建議清單（只在打字的那格有焦點時出現）。 */
function SugPanel({ value, pool, onPick }: { value: string; pool: Pool; onPick: (v: string) => void }) {
  const { c } = useTheme();
  const list = useSuggestions(value, pool, true, true).filter((x) => !AMG_TERMS.includes(x.trim()));
  if (!list.length) return null;
  return (
    <View style={[styles.sug, { borderColor: c.accentText, backgroundColor: c.surface }]}>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 180 }}>
        {list.map((x) => (
          <Pressable key={x} onPress={() => onPick(x)} accessibilityRole="button" accessibilityLabel={`選用 ${x}`} style={styles.opt}>
            <AppText numberOfLines={1}>{x}</AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** 小勾選（無／不固定），放在會後會框內右邊。 */
function TermCheck({ text, on, onToggle }: { text: string; on: boolean; onToggle: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onToggle} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={text} style={styles.check}>
      <Icon name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.accentText : c.textMuted} />
      <Text style={{ fontWeight: "700", fontSize: 15, color: c.text }}>{text}</Text>
    </Pressable>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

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
  const [failed, setFailed] = useState(false);
  const keys = (Object.keys(start) as (keyof typeof start)[]).filter((k) => v[k].trim() !== start[k].trim());
  const amgTerm = AMG_TERMS.includes(v.amg.trim()) ? v.amg.trim() : null;

  // 加入日期拆成年、月、日三格；三格都選齊才算有日期。
  const [jy, jm, jd] = (() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.join) ?? /^(\d{4})?-(\d{2})?-(\d{2})?$/.exec(v.join);
    return [m?.[1] ?? "", m?.[2] ? String(Number(m[2])) : "", m?.[3] ? String(Number(m[3])) : ""];
  })();
  const setJoin = (y: string, m: string, d: string) => {
    const dd = y && m && d ? String(Math.min(Number(d), daysIn(Number(y), Number(m)))) : d;
    set("join")(!y && !m && !d ? "" : `${y}-${m ? pad2(Number(m)) : ""}-${dd ? pad2(Number(dd)) : ""}`);
  };
  const thisYear = new Date().getFullYear();
  const yearOpts: Opt[] = [{ key: "", label: "（不填）" }, ...Array.from({ length: 61 }, (_, i) => ({ key: String(thisYear - i), label: `${thisYear - i}` }))];
  const monthOpts: Opt[] = Array.from({ length: 12 }, (_, i) => ({ key: String(i + 1), label: `${i + 1}月` }));
  const dayOpts: Opt[] = Array.from({ length: jy && jm ? daysIn(Number(jy), Number(jm)) : 31 }, (_, i) => {
    const wd = jy && jm ? new Date(Number(jy), Number(jm) - 1, i + 1).getDay() : -1;
    return { key: String(i + 1), label: wd < 0 ? `${i + 1}日` : `${i + 1}（${"日一二三四五六"[wd]}）`, danger: wd === 0 || wd === 6 };
  });

  const save = async () => {
    if (keys.includes("join") && v.join && !/^\d{4}-\d{2}-\d{2}$/.test(v.join)) return setError("加入日期的年、月、日要選齊（或年選「不填」清除）");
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
  const rankOpts: Opt[] = [{ key: "", label: "（未填）" }, ...rankOptions.map((o) => ({ key: o.value, label: o.label })), ...(member.rank && !rankOptions.some((o) => o.value === member.rank) ? [{ key: member.rank, label: member.rankLabel }] : [])];
  const centerOpts: Opt[] = [{ key: "", label: "（無）" }, ...[...new Set([...(centers.data ?? []), ...(member.center ? [member.center] : [])])].map((x) => ({ key: x, label: centerTitle(x) }))];
  const main = member.legalName || member.name || "（沒有顯示名稱）";
  const nick = member.legalName && member.name && member.name !== member.legalName ? member.name : "";
  const [focusKey, setFocusKey] = useState<"plat" | "diam" | "amg" | null>(null);
  const focusOn = (k: "plat" | "diam" | "amg") => (f: boolean) => setFocusKey((cur) => (f ? k : cur === k ? null : cur));
  const sug = (k: "plat" | "diam" | "amg", pool: Pool) => (focusKey === k ? <SugPanel value={v[k]} pool={pool} onPick={(x) => (set(k)(x), setFocusKey(null))} /> : null);

  return (
    <EditSheet title="" onClose={onClose} onSave={save} dirty={keys.length > 0} busy={busy} error={error} saveLabel="儲存">
      <View style={{ gap: space.sm, marginTop: -space.sm }}>
        <View style={[styles.card, { borderColor: c.border, backgroundColor: c.surface }]}>
          {member.avatarUrl && !failed ? (
            <Image source={{ uri: member.avatarUrl }} onError={() => setFailed(true)} style={[styles.av, { backgroundColor: c.surfaceMuted }]} accessibilityIgnoresInvertColors />
          ) : (
            <View style={[styles.av, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
              <AppText variant="headline" style={{ color: c.accentText }}>{main.trim().slice(0, 1) || "?"}</AppText>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="headline" numberOfLines={1}>
              {main}
              {nick ? <AppText variant="callout" tone="muted">{`（${nick}）`}</AppText> : null}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>協助修改・直接生效、會通知會員</AppText>
          </View>
          <Pressable onPress={() => { onClose(); router.push({ pathname: "/people", params: { sub: member.memberId } }); }} accessibilityRole="button" accessibilityLabel="前往個人頁" style={styles.link}>
            <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>個人頁 ›</AppText>
          </Pressable>
        </View>
        <View style={styles.row}>
          <PickBox label="獎銜" value={v.rank} options={rankOpts} onChange={set("rank")} />
          <PickBox label="中心" value={v.center} options={centerOpts} onChange={set("center")} />
        </View>
        <View style={styles.row}>
          <NameBox label="上手白金" value={v.plat} onChange={set("plat")} onFocusChange={focusOn("plat")} />
          <NameBox label="上手鑽石" value={v.diam} onChange={set("diam")} onFocusChange={focusOn("diam")} />
        </View>
        {sug("plat", "upline_platinum")}
        {sug("diam", "upline_diamond")}
        <View style={styles.row}>
          <NameBox
            label="會後會小組白金領導人"
            value={amgTerm ? "" : v.amg}
            onChange={set("amg")}
            disabled={!!amgTerm}
            onFocusChange={focusOn("amg")}
            right={
              <View style={{ flexDirection: "row", gap: space.sm }}>
                {AMG_TERMS.map((t) => (
                  <TermCheck key={t} text={t} on={amgTerm === t} onToggle={() => set("amg")(amgTerm === t ? (start.amg && !AMG_TERMS.includes(start.amg) ? start.amg : v.plat) : t)} />
                ))}
              </View>
            }
          />
        </View>
        {amgTerm ? null : sug("amg", "after_meeting_group")}
        <View style={styles.row}>
          <TextBox label="系統" value={v.system} onChange={set("system")} placeholder="例如：寰宇" />
          <TextBox label="頭銜" value={v.title} onChange={set("title")} placeholder="講師、經理" />
        </View>
        <View style={styles.row}>
          <PickBox label="加入日期・年" value={jy} options={yearOpts} onChange={(y) => (y ? setJoin(y, jm, jd) : setJoin("", "", ""))} flex={1.1} />
          <PickBox label="月" value={jm} options={monthOpts} onChange={(m) => setJoin(jy, m, jd)} flex={0.8} />
          <PickBox label="日" value={jd} options={dayOpts} onChange={(d) => setJoin(jy, jm, d)} flex={1.1} />
        </View>
      </View>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  box: { height: BOX_H, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 10, paddingTop: 5 },
  lbl: { fontSize: 12, lineHeight: 15 },
  boxBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0 },
  input: { flex: 1, minWidth: 0, paddingVertical: 0, height: 30 },
  card: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md },
  av: { width: 44, height: 44, borderRadius: 22 },
  link: { minHeight: 44, justifyContent: "center", paddingLeft: space.xs },
  item: { minHeight: 48, paddingHorizontal: space.md, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth },
  sug: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden" },
  opt: { minHeight: 44, paddingHorizontal: space.md, justifyContent: "center" },
  check: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 40 },
});
