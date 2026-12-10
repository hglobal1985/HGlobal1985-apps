import { createContext, useContext, useState, type ReactNode } from "react";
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
import { afterSheetClose } from "@/lib/sheet-back";

/**
 * 協助修改面板（杜杜龍 2026-12-07：C 款兩欄，且**整個面板一頁塞完、不可上下捲動**，靠排版與間距而不是縮小字）：
 * - 欄位名稱放進框內左上角（不另佔一行）；框與框之間 8 像素。
 * - 上方會員卡只有姓名（點一下就能直接改本名；暱稱不能改）（杜杜龍 2026-12-07 拿掉下方灰色說明），右邊「個人頁 ›」。
 * - 排列（杜杜龍 2026-12-07）：左欄 職稱、獎銜、系統、中心；右欄 上手白金、上手鑽石、會後會白金小組（佔兩格高，「無／不固定」在框內第二行）；最下面加入日期 年｜月｜日。
 * - 職稱＝中央欄位 job_title（中央畫面叫「頭銜」，杜杜龍指定這裡叫「職稱」），輸入時顯示中央關聯詞（pool=job_title），多個用頓號分開。
 * - 只送有改的欄位；改完直接生效（不用再審核），中央會通知會員。
 */
const AMG_TERMS = ["無", "不固定"];
const NONE = "無";
const OTHER = "__other__";
const BOX_H = 54;
/** 放在左右直欄裡的框：高度固定、不被拉長（直欄裡 flex 會變成縱向撐滿）。 */
const InCol = createContext(false);
type Opt = { key: string; label: string; danger?: boolean };

/** 框內左上角的小欄名＋內容。 */
function Box({ label, children, onPress, accessibilityLabel, flex = 1, height, column, float, grow, focused }: { label: string; children: ReactNode; onPress?: () => void; accessibilityLabel?: string; flex?: number; height?: number; column?: boolean; float?: ReactNode; /** 內容多時往下長高（職稱標籤）。 */ grow?: boolean; focused?: boolean }) {
  const { c } = useTheme();
  const body = (
    <>
      <Text numberOfLines={1} style={[styles.lbl, { color: c.textMuted }]}>
        {label}
      </Text>
      <View style={[styles.boxBody, column && styles.boxCol, grow ? { flex: 0, flexGrow: 1, flexShrink: 0, paddingTop: 2, alignItems: "flex-start" as const } : null]}>{children}</View>
      {float}
    </>
  );
  const inCol = useContext(InCol);
  const st = [styles.box, inCol ? { alignSelf: "stretch" as const } : { flex }, { borderColor: c.border, backgroundColor: c.surface }, height ? { height } : null, grow ? { height: "auto" as const, minHeight: BOX_H, paddingBottom: 5 } : null, focused ? { borderColor: c.accentText } : null, float ? { zIndex: 50 } : null];
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={st}>
      {body}
    </Pressable>
  ) : (
    <View style={st}>{body}</View>
  );
}

/** 下拉選擇（點框開上拉清單）。 */
function PickBox({ label, value, options, onChange, flex, none, shown, disabled }: { label: string; value: string; options: Opt[]; onChange: (v: string) => void; flex?: number; /** 框內右邊的「無」勾選（和會員自己的資料表單同一個規則）。 */ none?: { on: boolean; onToggle: () => void; disabled?: boolean }; /** 框內顯示的字（不給就用選中的選項）。 */ shown?: string; /** 鎖住：點不開、變淡（勾了「無」、中心還不能選）。 */ disabled?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.key === value);
  const text = shown ?? (cur && value ? cur.label : "（未填）");
  return (
    <>
      <Box label={label} flex={flex} onPress={disabled ? undefined : () => setOpen(true)} accessibilityLabel={`${label}：${text}`}>
        <Text numberOfLines={1} style={[type.body, { flex: 1, color: disabled || !(shown ?? (cur && value)) ? c.textMuted : cur?.danger ? c.danger : c.text }]}>
          {text}
        </Text>
        {disabled ? null : <Icon name="chevron-down" size={18} color={c.textMuted} />}
        {none ? (
          <View style={{ opacity: none.disabled ? 0.45 : 1 }} pointerEvents={none.disabled ? "none" : "auto"}>
            <TermCheck text="無" on={none.on} onToggle={none.onToggle} />
          </View>
        ) : null}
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

type Pool = "upline_platinum" | "upline_diamond" | "after_meeting_group" | "job_title" | "education_system";
/** 上手白金／上手鑽石／會後會小組白金領導人：可自由輸入；點進去時，面板在這一排下方列出中央的名字建議（框本身高度不變）。 */
function NameBox({ label, value, onChange, disabled, right, onFocusChange, height, placeholder = "（未填）", sug, up }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; right?: ReactNode; onFocusChange: (f: boolean) => void; height?: number; placeholder?: string; /** 關聯詞清單：浮在上層、寬度跟這一格一樣（杜杜龍 2026-12-07）。 */ sug?: ReactNode; /** 往上展開（靠近面板底部的格子）。 */ up?: boolean }) {
  return (
    <Box label={label} height={height} column={!!height} float={sug ? <View style={[styles.float, up ? { bottom: "100%", marginBottom: 4 } : { top: "100%", marginTop: 4 }]}>{sug}</View> : null}>
      <SuggestField
        value={disabled ? "" : value}
        editable={!disabled}
        onChange={onChange}
        onFocusChange={onFocusChange}
        accessibilityLabel={label}
        placeholder={disabled ? "" : placeholder}
        inputStyle={[styles.input, { borderWidth: 0, minHeight: 0, paddingHorizontal: 0, backgroundColor: "transparent" }, height ? styles.inputCol : null]}
      />
      {right}
    </Box>
  );
}

/** 名字建議清單（只在打字的那格有焦點時出現）。 */
function SugPanel({ value, pool, onPick }: { value: string; pool: Pool; onPick: (v: string) => void }) {
  const { c } = useTheme();
  const list = useSuggestions(value, pool, true, pool !== "job_title").filter((x) => !AMG_TERMS.includes(x.trim()));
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
  // 系統清單（中央詞庫）與「哪些系統算寰宇」：和會員自己的資料表單同一份來源（杜杜龍 2026-12-10 要兩個表單規則一致）。
  const sysTerms = useApi<string[]>("/me/vocab?pool=education_system&q=");
  const prof = useApi<{ hglobalSystems: string[] }>("/me/central-profile");
  const start = {
    rank: member.rank,
    system: member.system,
    center: member.center,
    plat: member.uplinePlatinum,
    diam: member.uplineDiamond,
    amg: member.afterMeetingGroup,
    join: member.joinDate,
    title: member.jobTitle.join("、"),
    legal: member.legalName,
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
  const yearOpts: Opt[] = [{ key: "", label: "（不填）" }, ...Array.from({ length: thisYear - 1900 + 1 }, (_, i) => ({ key: String(thisYear - i), label: `${thisYear - i}年` }))];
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
      if (k === "legal") body.legal_name = x || null;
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
  // 獎銜、系統、中心的規則照會員自己的資料表單（杜杜龍 2026-12-10）：
  // 獎銜清單不含「無」，改用框內「無」勾選（存 none）；系統＝中央清單＋「其他」自訂＋「無」；
  // 中心只有系統是寰宇才能選，換成非寰宇系統（含「無」）中心自動「無」，回到寰宇就清空重選；中心也有「無」勾選。
  const rankNone = v.rank === "none";
  const rankOpts: Opt[] = [{ key: "", label: "（未填）" }, ...rankOptions.filter((o) => o.value !== "none").map((o) => ({ key: o.value, label: o.label })), ...(member.rank && member.rank !== "none" && !rankOptions.some((o) => o.value === member.rank) ? [{ key: member.rank, label: member.rankLabel }] : [])];
  const centerList = [...new Set([...(centers.data ?? []), ...(member.center && member.center !== NONE ? [member.center] : [])])];
  const centerNone = v.center.trim() === NONE;
  const centerOpts: Opt[] = [{ key: "", label: "（未填）" }, ...centerList.map((x) => ({ key: x, label: centerTitle(x) }))];
  const sysList = sysTerms.data ?? [];
  const sysVal = v.system.trim();
  const sysNone = sysVal === NONE;
  const hgList = prof.data?.hglobalSystems ?? [];
  const nrm = (x: string) => x.trim().toLowerCase();
  // 讀不到「寰宇系統」清單時不鎖中心（避免整個中心欄不能用）。
  const isHg = (x: string) => !hgList.length || (!!x.trim() && x.trim() !== NONE && hgList.some((h) => nrm(h) === nrm(x)));
  const systemHg = isHg(sysVal);
  const [sysOtherPick, setSysOtherPick] = useState<boolean | null>(null);
  const sysOther = !sysNone && (sysOtherPick ?? (!!sysVal && !!sysList.length && !sysList.includes(sysVal)));
  const setSystem = (x: string) =>
    setV((st) => {
      const t = x.trim();
      const center = !hgList.length ? st.center : isHg(t) ? (st.center.trim() === NONE ? "" : st.center) : t ? NONE : "";
      return { ...st, system: x, center };
    });
  const sysOpts: Opt[] = [{ key: "", label: "（未填）" }, ...sysList.map((x) => ({ key: x, label: x })), { key: OTHER, label: "其他" }];
  // 職稱＝一個框裡多個標籤（和會員自己的表單一樣）：點建議或自己打，打到逗號、頓號、空白或按完成就變成一個標籤，✕ 移除。
  const [jtDraft, setJtDraft] = useState("");
  const [jtFocus, setJtFocus] = useState(false);
  const jtAll = v.title.split(/[,，、]/).map((t) => t.trim()).filter(Boolean);
  const jtChips = jtDraft.trim() && jtAll[jtAll.length - 1] === jtDraft.trim() ? jtAll.slice(0, -1) : jtAll;
  const setJt = (chips: string[], draft: string) => {
    const list = [...new Set(chips.map((t) => t.trim().slice(0, 50)).filter(Boolean))].slice(0, 10);
    setJtDraft(draft);
    set("title")([...list, ...(draft.trim() && !list.includes(draft.trim()) ? [draft.trim()] : [])].join("、"));
  };
  const typeJt = (t: string) => {
    const parts = t.split(/[,，、;；\s]+/);
    const rest = parts.pop() ?? "";
    setJt([...jtChips, ...parts], rest.slice(0, 50));
  };
  const jtSug = useSuggestions(jtDraft, "job_title", jtFocus, true).filter((x) => !jtChips.includes(x));
  // 會後會白金小組預設跟著上手白金（和會員自己的表單一樣）：原本就跟上手白金一樣（或空白）時，改上手白金會一起變；自己改過就不再跟。
  const [amgFollow, setAmgFollow] = useState(!start.amg.trim() || start.amg.trim() === start.plat.trim());
  const setPlat = (x: string) => setV((st) => ({ ...st, plat: x, ...(amgFollow ? { amg: x } : {}) }));
  const setAmgText = (x: string) => (setAmgFollow(false), set("amg")(x));
  const main = v.legal || member.name || "（沒有姓名）";
  const nick = member.name && member.name !== main ? member.name : "";
  const [editName, setEditName] = useState(false);
  type SK = "plat" | "diam" | "amg" | "title" | "system";
  const [focusKey, setFocusKey] = useState<SK | null>(null);
  const focusOn = (k: SK) => (f: boolean) => setFocusKey((cur) => (f ? k : cur === k ? null : cur));
  const POOL: Record<Exclude<SK, "title">, Pool> = { plat: "upline_platinum", diam: "upline_diamond", amg: "after_meeting_group", system: "education_system" };
  /** 只有正在打字的那一格會有關聯詞清單（浮在上層）。 */
  const sugFor = (k: SK) =>
    focusKey !== k || k === "title" ? null : k === "amg" && amgTerm ? null : (
      <SugPanel value={v[k]} pool={POOL[k]} onPick={(x) => (k === "plat" ? setPlat(x) : k === "amg" ? setAmgText(x) : k === "system" ? setSystem(x) : set(k)(x), setFocusKey(null))} />
    );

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
            {/* 按編輯時保留原本顯示的名字，不要變空白（杜杜龍 2026-12-10）；沒改就離開，不算修改。 */}
            {editName ? (
              <TextInput value={v.legal} onChangeText={(x) => set("legal")(x.slice(0, 50))} onBlur={() => (!start.legal && v.legal.trim() === (member.name ?? "").trim() ? set("legal")("") : null, setEditName(false))} autoFocus selectTextOnFocus={false} placeholder="真實姓名" placeholderTextColor={c.textMuted} accessibilityLabel="真實姓名" style={[type.headline, styles.nameInput, { color: c.text, borderColor: c.accentText }]} />
            ) : (
              <Pressable onPress={() => (v.legal ? null : set("legal")(main === "（沒有姓名）" ? "" : main), setEditName(true))} accessibilityRole="button" accessibilityLabel="修改真實姓名" style={styles.nameTap}>
                <AppText variant="headline" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {main}
                  {nick ? <AppText variant="callout" tone="muted">{`（${nick}）`}</AppText> : null}
                </AppText>
                <Icon name="create-outline" size={18} color={c.accentText} />
              </Pressable>
            )}
          </View>
          <Pressable onPress={() => { onClose(); afterSheetClose(() => router.push({ pathname: "/people", params: { sub: member.memberId } })); }} accessibilityRole="button" accessibilityLabel="前往個人頁" style={styles.link}>
            <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>個人頁 ›</AppText>
          </Pressable>
        </View>
        <View style={styles.row}>
          <InCol.Provider value>
            <View style={styles.col}>
              <Box
                label="職稱"
                grow
                focused={jtFocus}
                float={
                  jtFocus && jtSug.length ? (
                    <View style={[styles.float, { top: "100%", marginTop: 4 }]}>
                      <View style={[styles.sug, { borderColor: c.accentText, backgroundColor: c.surface }]}>
                        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 180 }}>
                          {jtSug.map((x) => (
                            <Pressable key={x} onPress={() => setJt([...jtChips, x], "")} accessibilityRole="button" accessibilityLabel={`新增職稱 ${x}`} style={styles.opt}>
                              <AppText numberOfLines={1}>{x}</AppText>
                            </Pressable>
                          ))}
                        </ScrollView>
                      </View>
                    </View>
                  ) : null
                }
              >
                <View style={styles.chips}>
                  {jtChips.map((t) => (
                    <View key={t} style={[styles.jtChip, { backgroundColor: c.accentSoft }]}>
                      <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: c.accentText, fontWeight: "700", flexShrink: 1 }}>{t}</Text>
                      <Pressable onPress={() => setJt(jtChips.filter((x) => x !== t), jtDraft)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`移除職稱 ${t}`}>
                        <Icon name="close" size={14} color={c.accentText} />
                      </Pressable>
                    </View>
                  ))}
                  <TextInput
                    value={jtDraft}
                    onChangeText={typeJt}
                    onFocus={() => setJtFocus(true)}
                    onBlur={() => setTimeout(() => setJtFocus(false), 250)}
                    onSubmitEditing={() => setJt([...jtChips, jtDraft], "")}
                    blurOnSubmit={false}
                    placeholder={jtChips.length ? "" : "輸入或點選"}
                    placeholderTextColor={c.textMuted}
                    accessibilityLabel="新增職稱"
                    autoCorrect={false}
                    returnKeyType="done"
                    style={[type.body, { flexGrow: 1, flexBasis: 50, minWidth: 50, height: 26, paddingVertical: 0, color: c.text, outlineStyle: "none" } as never]}
                  />
                </View>
              </Box>
              <PickBox label="獎銜" value={rankNone ? "" : v.rank} options={rankOpts} onChange={set("rank")} disabled={rankNone} shown={rankNone ? "無" : undefined} none={{ on: rankNone, onToggle: () => set("rank")(rankNone ? "" : "none") }} />
              <PickBox
                label="系統"
                value={sysNone ? "" : sysOther ? OTHER : v.system}
                options={sysOpts}
                onChange={(k) => (setSysOtherPick(k === OTHER), setSystem(k === OTHER ? "" : k))}
                disabled={sysNone}
                shown={sysNone ? "無" : sysOther ? "其他" : v.system || "（未填）"}
                none={{ on: sysNone, onToggle: () => (setSysOtherPick(false), setSystem(sysNone ? "" : NONE)) }}
              />
              {sysOther ? (
                // 系統選「其他」：中心那格換成自訂系統輸入（和會員自己的表單一樣）。
                <NameBox label="自訂系統" value={v.system} onChange={setSystem} onFocusChange={focusOn("system")} placeholder="請輸入系統名稱" sug={sugFor("system")} up />
              ) : (
                <PickBox
                  label="中心"
                  value={centerNone || !systemHg ? "" : v.center}
                  options={centerOpts}
                  onChange={set("center")}
                  disabled={centerNone || !systemHg}
                  shown={!systemHg ? (sysVal ? "無" : "先選系統") : centerNone ? "無" : undefined}
                  none={{ on: !systemHg ? !!sysVal : centerNone, disabled: !systemHg, onToggle: () => set("center")(centerNone ? "" : NONE) }}
                />
              )}
            </View>
            <View style={styles.col}>
              <NameBox label="上手白金" value={v.plat} onChange={setPlat} onFocusChange={focusOn("plat")} sug={sugFor("plat")} />
              <NameBox label="上手鑽石" value={v.diam} onChange={set("diam")} onFocusChange={focusOn("diam")} sug={sugFor("diam")} />
              <NameBox
                label="會後會白金小組"
                height={BOX_H * 2 + space.sm}
                value={amgTerm ? "" : v.amg}
                onChange={setAmgText}
                disabled={!!amgTerm}
                placeholder="預設同上手白金"
                onFocusChange={focusOn("amg")}
                sug={sugFor("amg")}
                up
                right={
                  <View style={{ flexDirection: "row", gap: space.md }}>
                    {AMG_TERMS.map((t) => (
                      <TermCheck key={t} text={t} on={amgTerm === t} onToggle={() => (amgTerm === t ? (setAmgFollow(true), set("amg")(v.plat)) : (setAmgFollow(false), set("amg")(t)))} />
                    ))}
                  </View>
                }
              />
            </View>
          </InCol.Provider>
        </View>
        <View style={styles.row}>
          {/* 加入年份（杜杜龍 2026-12-10：和會員資料面板一樣只留「年」）：沿用原本的月日，沒有就存 1 月 1 日、今年不超過今天。 */}
          <PickBox label="加入年份" value={jy} options={yearOpts} onChange={(y) => {
            if (!y) return setJoin("", "", "");
            const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
            const v = `${y}-${pad2(Number(jm || 1))}-${pad2(Number(jd || 1))}`;
            if (v > today) return set("join")(y === today.slice(0, 4) ? today : `${y}-01-01`);
            setJoin(y, jm || "1", jd || "1");
          }} flex={1} />
        </View>
      </View>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  col: { flex: 1, minWidth: 0, gap: space.sm },
  boxCol: { flexDirection: "column", alignItems: "stretch", justifyContent: "space-around" },
  inputCol: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", height: 34 },
  nameTap: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  nameInput: { minHeight: 44, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: space.sm, paddingVertical: 0 },
  box: { height: BOX_H, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 10, paddingTop: 5 },
  lbl: { fontSize: 12, lineHeight: 15, flexShrink: 0, minHeight: 15 },
  boxBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0 },
  input: { flex: 1, minWidth: 0, paddingVertical: 0, height: 30 },
  card: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md },
  av: { width: 44, height: 44, borderRadius: 22 },
  link: { minHeight: 44, justifyContent: "center", paddingLeft: space.xs },
  item: { minHeight: 48, paddingHorizontal: space.md, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth },
  sug: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden", ...({ boxShadow: "0 6px 18px rgba(0,0,0,0.18)" } as object) },
  float: { position: "absolute", left: -1, right: -1 },
  opt: { minHeight: 44, paddingHorizontal: space.md, justifyContent: "center" },
  chips: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, minWidth: 0 },
  jtChip: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 999, paddingLeft: 8, paddingRight: 4, paddingVertical: 1, maxWidth: "100%" },
  check: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 40 },
});
