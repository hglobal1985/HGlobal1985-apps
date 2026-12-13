import { createContext, useContext, useEffect, useRef, useState, type ElementRef, type ReactNode } from "react";
import { CoupleTag, SelfCoupleTag } from "@/features/couples/couple-tag";
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type HostInstance } from "react-native";
import { SuggestField, useSuggestions } from "@/features/admin/suggest-input";
import { centerTitle } from "@/features/format";
import { shortRank } from "@/features/rank-short";
import { useApi } from "@/state/session";
import { useDesktopHScroll } from "@/lib/desktop-hscroll";
import { elderTextScale } from "@/lib/elder-mode";
import { UI_SCALE } from "@/theme/ui-scale";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon, OutlinePill, PillRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { EditSheet } from "@/features/course-edit/edit-sheet";

/**
 * 會員基本資料欄位模組（杜杜龍 2026-12-10：「代填會員資料」面板做成模組，會員自己的「會員基本資料」也共用這一份）。
 * 版面（兩欄、欄位名稱在框內左上角、框與框間距 8）：
 * - 第一列：頭像＋真實姓名欄位（一開始就能直接打字）；不顯示暱稱（杜杜龍 2026-12-12）。
 * - 第二列：職稱（一整列；多個標籤，點建議或自己打，✕ 移除）。
 * - extra（會員自己用：會員編號＋「非 Amway 會員」）。
 * - 左欄：加入年份、獎銜、系統、中心（系統選「其他」時這格換成「自訂系統」）；右欄：上手白金、上手鑽石、會後會白金小組（兩格高）。
 * 規則（和中央會員串接指令一致）：
 * - 獎銜清單不列「無」，改用框內「無」勾選（存 none）；系統、中心也有「無」勾選。
 * - **勾了「無」又取消（還沒儲存前）：還原成勾之前的內容**（杜杜龍 2026-12-10），不是變空白。
 * - 中心只有系統是寰宇才能選；換成非寰宇系統（含「無」）中心自動「無」；換回寰宇時還原成之前選的中心。
 * - 會後會預設跟著上手白金（原本就一樣或空白時），自己改過就不再跟；勾「無／不固定」鎖住輸入框，取消勾選還原。
 * - 只負責畫面與欄位規則；讀取、必填檢查、儲存由使用的地方決定（代填面板、會員自己的面板）。
 */
export type MemberVals = { legal: string; title: string; rank: string; system: string; center: string; plat: string; diam: string; amg: string; join: string };
export type MemberKey = keyof MemberVals;

/**
 * 必填規則（杜杜龍 2026-12-10，模組唯一一份）：除了「職稱」以外全部必填；勾了「非 Amway 會員」只剩真實姓名必填。
 * 中心只有系統是寰宇才需要填（非寰宇會自動「無」）。hglobalSystems 讀不到時中心一律要填。
 */
export function memberMissing(v: MemberVals, opts: { amway: boolean; hglobalSystems: string[] }): MemberKey[] {
  const out: MemberKey[] = [];
  if (!v.legal.trim()) out.push("legal");
  if (!opts.amway) return out;
  const sys = v.system.trim();
  const hg = !opts.hglobalSystems.length || (!!sys && sys !== NONE && opts.hglobalSystems.some((h) => nrm(h) === nrm(sys)));
  for (const k of ["join", "rank", "system", "plat", "diam", "amg"] as MemberKey[]) if (!v[k].trim()) out.push(k);
  if (hg && !v.center.trim()) out.push("center");
  return out;
}

/** 欄位中文名稱（儲存時紅字列出哪些沒填，杜杜龍 2026-12-12）。amg 的名稱以中央給的為準，呼叫端可覆蓋。 */
export const MEMBER_KEY_LABEL: Record<MemberKey, string> = { legal: "真實姓名", title: "職稱", rank: "獎銜", system: "系統", center: "中心", plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人", join: "加入安麗年份" };

const NONE = "無";
const OTHER = "__other__";
const AMG_TERMS = ["無", "不固定"];
const BOX_H = 54;
const pad2 = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
const nrm = (x: string) => x.trim().toLowerCase();

/** 放在左右直欄裡的框：高度固定、不被拉長。 */
const InCol = createContext(false);
type Opt = { key: string; label: string; danger?: boolean };

/** 框內左上角的小欄名（可帶橘色小標籤：通過／審核中／變更需再重新審核）＋內容。bad＝必填沒填，橘框淡橘底。 */
export function FieldBox({ label, tag, children, onPress, accessibilityLabel, flex = 1, height, column, float, grow, focused, bad }: { label: string; tag?: string; children: ReactNode; onPress?: () => void; accessibilityLabel?: string; flex?: number; height?: number; column?: boolean; float?: ReactNode; grow?: boolean; focused?: boolean; bad?: boolean }) {
  const { c } = useTheme();
  const inCol = useContext(InCol);
  const body = (
    <>
      <View style={styles.lblRow}>
        <Text numberOfLines={1} style={[styles.lbl, { color: c.textMuted, flexShrink: 1 }]}>
          {label}
        </Text>
        {tag ? (
          <View style={[styles.tag, { backgroundColor: c.warningSoft, borderColor: c.warning }]}>
            <Text numberOfLines={1} style={{ color: c.warning, fontSize: 11, fontWeight: "800", lineHeight: 13 }}>{tag}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.boxBody, column && styles.boxCol, grow ? { flex: 0, flexGrow: 1, flexShrink: 0, paddingTop: 2, alignItems: "flex-start" as const } : null]}>{children}</View>
      {float}
    </>
  );
  const st = [
    styles.box,
    inCol ? { alignSelf: "stretch" as const } : { flex },
    { borderColor: c.border, backgroundColor: c.surface },
    height ? { height } : null,
    grow ? { height: "auto" as const, minHeight: BOX_H, paddingBottom: 5 } : null,
    focused ? { borderColor: c.accentText } : null,
    bad ? { borderColor: c.warning, borderWidth: 2, backgroundColor: c.warningSoft } : null,
    float ? { zIndex: 50 } : null,
  ];
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={st}>
      {body}
    </Pressable>
  ) : (
    <View style={st}>{body}</View>
  );
}

/** 一般文字輸入框（框內欄名）：會員自己的「會員編號」用。 */
export function TextBox({ label, value, onChange, placeholder, bad, numeric, disabled }: { label: string; value: string; onChange?: (v: string) => void; placeholder?: string; bad?: boolean; numeric?: boolean; disabled?: boolean }) {
  const { c } = useTheme();
  const filled = useFilledStyle();
  return (
    <FieldBox label={label} bad={bad}>
      <TextInput value={value} onChangeText={onChange} editable={!disabled && !!onChange} placeholder={placeholder ?? "（未填）"} placeholderTextColor={c.textMuted} keyboardType={numeric ? "number-pad" : "default"} inputMode={numeric ? "numeric" : undefined} accessibilityLabel={label} style={[type.body, styles.input, { ...(value ? filled : null), outlineStyle: "none" } as never]} />
    </FieldBox>
  );
}

/** 小勾選（無／不固定）。 */
function TermCheck({ text, on, onToggle, disabled }: { text: string; on: boolean; onToggle: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onToggle} disabled={disabled} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }} accessibilityLabel={text} style={[styles.check, { opacity: disabled ? 0.45 : 1 }]}>
      <Icon name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.accentText : c.textMuted} />
      <Text style={{ fontWeight: "700", fontSize: 15, color: c.text }}>{text}</Text>
    </Pressable>
  );
}

/**
 * 下拉欄位裡的文字完整顯示、不出現「…」（杜杜龍 2026-12-13）：量出可用寬度，放不下先縮小字級（最小 12），再不行換兩行並縮小（最小 9）。
 * 網頁不支援 adjustsFontSizeToFit，所以自己算；App 另加 adjustsFontSizeToFit 保底。
 * 字級已含平板／至尊倍數，所以標 noScale，不讓全站放大重複乘。
 */
const FIT_NO_SCALE = { dataSet: { noScale: "" } } as object;
function FitPickText({ text, color, bold }: { text: string; color: string; bold?: boolean }) {
  const [w, setW] = useState(0);
  const max = Math.round(type.body.fontSize * UI_SCALE * elderTextScale());
  const units = [...text].reduce((n, ch) => n + (/[⺀-鿿＀-￯]/.test(ch) ? 1 : 0.58), 0) || 1;
  // 放不下時先縮小字級維持一行（最小 12）；縮到 12 還放不下才換兩行，兩行的字級同時受「每行字數」與欄位高度限制（最大 13），
  // 不會把欄位撐高（杜杜龍 2026-12-13：換兩行之外也要自動縮小）。
  const one = w ? Math.floor((w - 2) / units) : max;
  const lines = one >= 12 ? 1 : 2;
  const two = w ? Math.min(13, Math.floor((w - 2) / Math.ceil(units / 2 + 0.01))) : max;
  const size = Math.max(9, Math.min(max, lines === 1 ? one : two));
  return (
    <View style={{ flex: 1, minWidth: 0 }} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      <Text numberOfLines={lines} ellipsizeMode="clip" adjustsFontSizeToFit minimumFontScale={0.5} {...FIT_NO_SCALE} style={[type.body, { fontSize: size, lineHeight: Math.round(size * (lines === 2 ? 1.2 : 1.5)), color }, bold ? { fontWeight: "800" } : null]}>
        {text}
      </Text>
    </View>
  );
}

/** 已填資料的字色：比主色更亮的綠＋粗體（杜杜龍 2026-12-13「避免混淆」）。 */
function useFilledStyle() {
  const { scheme } = useTheme();
  return { color: scheme === "dark" ? "#6FD39A" : "#12924F", fontWeight: "800" as const };
}

/** 下拉選擇（點框開上拉清單）；框內右邊可有「無」勾選。已填的值用綠色、未填灰色（杜杜龍 2026-12-13，避免混淆）。 */
function PickBox({ label, tag, value, options, onChange, none, shown, disabled, bad }: { label: string; tag?: string; value: string; options: Opt[]; onChange: (v: string) => void; none?: { on: boolean; onToggle: () => void; disabled?: boolean }; shown?: string; disabled?: boolean; bad?: boolean }) {
  const { c } = useTheme();
  const fs = useFilledStyle();
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.key === value);
  const text = shown ?? (cur && value ? cur.label : "（未填）");
  const filled = shown !== undefined ? shown !== "（未填）" : !!(cur && value);
  // 勾「無」帶出的「無」也算已填，一樣亮綠粗體（杜杜龍 2026-12-13）；只有「（未填）」「先選系統」這類提示字是灰色。
  const real = filled && text !== "先選系統";
  return (
    <>
      <FieldBox label={label} tag={tag} bad={bad} onPress={disabled ? undefined : () => setOpen(true)} accessibilityLabel={`${label}：${text}`}>
        <FitPickText text={text} color={!real ? c.textMuted : cur?.danger ? c.danger : fs.color} bold={real && !cur?.danger} />
        {disabled ? null : <Icon name="chevron-down" size={18} color={c.textMuted} />}
        {none ? <TermCheck text="無" on={none.on} onToggle={none.onToggle} disabled={none.disabled} /> : null}
      </FieldBox>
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

type Pool = "upline_platinum" | "upline_diamond" | "after_meeting_group" | "education_system";
/** 可自由輸入＋中央名字建議的框。 */
function DisabledText({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <View style={[styles.input, { justifyContent: "center" }]} accessibilityState={{ disabled: true }}>
      <Text numberOfLines={1} style={[type.body, { color: c.textMuted, opacity: 0.8 }]}>
        {text}
      </Text>
    </View>
  );
}

function NameBox({ label, value, onChange, disabled, shownDisabled, right, onFocusChange, height, placeholder = "（未填）", sug, up = true, bad }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; /** 鎖住時仍顯示內容（變淡），例如上手鑽石「同上」。 */ shownDisabled?: boolean; right?: ReactNode; onFocusChange: (f: boolean) => void; height?: number; placeholder?: string; sug?: ReactNode; up?: boolean; bad?: boolean }) {
  const filled = useFilledStyle();
  return (
    <FieldBox label={label} bad={bad} height={height} column={!!height} float={sug ? <View style={[styles.float, up ? { bottom: "100%", marginBottom: 4 } : { top: "100%", marginTop: 4 }]}>{sug}</View> : null}>
      {disabled ? (
        // 鎖住（上手鑽石「同上」、會後會「無／不固定」）：只顯示文字，不是輸入框，點不進去、也不會出現外框（杜杜龍 2026-12-10）。
        // 有內容＝已填寫，改成和其他已填欄位一樣的亮綠粗體，放不下自動縮小／換兩行（杜杜龍 2026-12-13）。
        shownDisabled && value ? (
          <View style={[styles.input, { flexDirection: "row", alignItems: "center" }]} accessibilityState={{ disabled: true }}>
            <FitPickText text={value} color={filled.color} bold />
          </View>
        ) : (
          <DisabledText text="" />
        )
      ) : (
      <SuggestField
        value={value}
        editable
        onChange={onChange}
        onFocusChange={onFocusChange}
        accessibilityLabel={label}
        placeholder={disabled ? "" : placeholder}
        inputStyle={[styles.input, value ? filled : null, { borderWidth: 0, minHeight: 0, paddingHorizontal: 0, backgroundColor: "transparent" }, height ? styles.inputCol : null]}
      />
      )}
      {right}
    </FieldBox>
  );
}

/** 建議膠囊列（D 款）：上方提示＋頁數、中間可左右滑的膠囊、下方頁碼圓點；只有一頁時不顯示頁數與圓點。職稱與上手白金等名字欄共用。 */
function SugChipRow({ items, onPick, title }: { items: string[]; onPick: (v: string) => void; title: string }) {
  const { c } = useTheme();
  const [vw, setVw] = useState(0);
  const [cw, setCw] = useState(0);
  const [x, setX] = useState(0);
  const pages = vw && cw > vw + 4 ? Math.ceil(cw / vw) : 1;
  const page = pages > 1 ? Math.min(pages - 1, Math.round((x / Math.max(1, cw - vw)) * (pages - 1))) : 0;
  // 電腦版也能左右滑（杜杜龍 2026-12-13）：滑鼠拖曳、滾輪（共用 useDesktopHScroll）＋左右箭頭、點頁碼圓點跳頁。
  const sv = useRef<ElementRef<typeof ScrollView>>(null);
  useDesktopHScroll(sv, [pages > 1]);
  const goPage = (i: number) => sv.current?.scrollTo({ x: Math.max(0, Math.min(cw - vw, i * vw)), animated: true });
  // 點箭頭、圓點時不讓輸入框失焦（失焦會收起建議列）。
  const keep = Platform.OS === "web" ? ({ onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } as object) : {};
  // 建議列一出現就自動捲到看得見（杜杜龍 2026-12-13：原本被鍵盤／面板下緣擋住，要手動往下滑才看得到）。
  // 網頁版用 scrollIntoView（只捲到剛好看得見，不跳太多）；等鍵盤升起、版面排好再捲。
  const box = useRef<HostInstance>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const go = () => (box.current as unknown as { scrollIntoView?: (o: object) => void } | null)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const t1 = setTimeout(go, 80);
    const t2 = setTimeout(go, 450);
    return () => (clearTimeout(t1), clearTimeout(t2));
  }, []);
  const arrow = (d: -1 | 1) => {
    const on = d < 0 ? page > 0 : page < pages - 1;
    return (
      <Pressable {...keep} disabled={!on} onPress={() => goPage(page + d)} hitSlop={6} accessibilityRole="button" accessibilityLabel={d < 0 ? "上一頁建議" : "下一頁建議"} style={[styles.sugArrow, { borderColor: on ? c.accent : c.border, opacity: on ? 1 : 0.4 }]}>
        <Icon name={d < 0 ? "chevron-back" : "chevron-forward"} size={16} color={on ? c.accentText : c.textMuted} />
      </Pressable>
    );
  };
  return (
    <View ref={box} style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 2 }}>
        <Text style={{ fontSize: 13, lineHeight: 18, color: c.accentText, fontWeight: "800" }}>{title}</Text>
        {pages > 1 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {arrow(-1)}
            <Text style={{ fontSize: 13, lineHeight: 18, color: c.textMuted, fontWeight: "700" }}>{`${page + 1} / ${pages}`}</Text>
            {arrow(1)}
          </View>
        ) : null}
      </View>
      <ScrollView
        ref={sv}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.jtSugRow}
        onLayout={(e) => setVw(Math.round(e.nativeEvent.layout.width))}
        onContentSizeChange={(w) => setCw(Math.round(w))}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
      >
        {items.map((t) => (
          <Pressable key={t} onPress={() => onPick(t)} accessibilityRole="button" accessibilityLabel={`${title} ${t}`} style={[styles.jtSug, { borderColor: c.accent, backgroundColor: c.accentSoft }]}>
            <Icon name="add" size={16} color={c.accentText} />
            <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 20, color: c.accentText, fontWeight: "700" }}>{t}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {pages > 1 ? (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 2, paddingTop: 2 }} accessibilityLabel={`第 ${page + 1} 頁，共 ${pages} 頁，可左右滑動`}>
          {Array.from({ length: pages }, (_, i) => (
            <Pressable key={i} {...keep} onPress={() => goPage(i)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`建議第 ${i + 1} 頁`} style={{ paddingHorizontal: 1.5, paddingVertical: 3 }}>
              <View style={{ height: 7, width: i === page ? 18 : 7, borderRadius: 4, backgroundColor: i === page ? c.accent : c.border }} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * 職稱欄位（共用模組，杜杜龍 2026-12-13：會員基本資料與教材「上台者」框一律用這一個，不可另做）：
 * 一個框內多個職稱膠囊（✕ 移除），打字或點建議加入；建議是框正下方一列可左右滑的「＋ 建議」膠囊（D 款），
 * 點進空白欄位先列「熱門職稱」。value／onChange 是用「、」接起來的字串。disabled＝灰色不能改（可附說明 note）。
 */
export function JobTitleField({ value, onChange, onFocusChange, disabled, note }: { value: string; onChange: (v: string) => void; onFocusChange?: (on: boolean) => void; disabled?: boolean; note?: string }) {
  const { c } = useTheme();
  const filledStyle = useFilledStyle();
  // 職稱標籤（杜杜龍 2026-12-13 回報「劉愛梅」的職稱變成「劉、愛、梅」）：以前標籤是從上層的 value 倒推（最後一個等於草稿就當草稿），
  // 上層 value 晚一拍更新（中文輸入法組字時連續觸發）就會把組字中的單一個字誤判成標籤，一個名字被拆成一個字一個標籤。
  // 改成標籤自己記在這裡、只在使用者按完成／打分隔符號／點建議時才變成標籤；上層 value 被外部改掉（不是這裡送出的）才重新讀入。
  const [jtDraft, setJtDraft] = useState("");
  const [jtFocus, setJtFocusRaw] = useState(false);
  const setJtFocus = (on: boolean) => (setJtFocusRaw(on), onFocusChange?.(on));
  const splitJt = (v: string) => [...new Set(v.split(/[,，、]/).map((t) => t.trim()).filter(Boolean))];
  const [jtChips, setJtChips] = useState<string[]>(() => splitJt(value));
  const sent = useRef(value); // 這裡最後一次送出去的 value
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setJtChips(splitJt(value));
    setJtDraft("");
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const setJt = (chips: string[], draft: string) => {
    const list = [...new Set(chips.map((t) => t.trim().slice(0, 50)).filter(Boolean))].slice(0, 10);
    setJtChips(list);
    setJtDraft(draft);
    const out = [...list, ...(draft.trim() && !list.includes(draft.trim()) ? [draft.trim()] : [])].join("、");
    sent.current = out;
    onChange(out);
  };
  const typeJt = (t: string) => {
    // 只有打了分隔符號（逗號、頓號、分號）才把前面的字變成標籤；空白不算（中文輸入法組字會出現空白）。
    const parts = t.split(/[,，、;；]+/);
    const rest = parts.pop() ?? "";
    setJt([...jtChips, ...parts], rest.slice(0, 50));
  };
  const jtSug = useSuggestions(jtDraft, "job_title", jtFocus && !disabled, true).filter((x) => !jtChips.includes(x));
  return (
    <>
      <View style={disabled ? { opacity: 0.55 } : null} pointerEvents={disabled ? "none" : "auto"}>
        <FieldBox label="職稱" grow focused={jtFocus}>
          <View style={styles.chips}>
            {jtChips.map((t) => (
              <View key={t} style={[styles.jtChip, { backgroundColor: c.accentSoft }]}>
                <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: c.accentText, fontWeight: "700", flexShrink: 1 }}>{t}</Text>
                {disabled ? null : (
                  <Pressable onPress={() => setJt(jtChips.filter((x) => x !== t), jtDraft)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`移除職稱 ${t}`}>
                    <Icon name="close" size={14} color={c.accentText} />
                  </Pressable>
                )}
              </View>
            ))}
            <TextInput
              value={jtDraft}
              editable={!disabled}
              onChangeText={typeJt}
              onFocus={() => setJtFocus(true)}
              onBlur={() => setTimeout(() => setJtFocus(false), 250)}
              onSubmitEditing={() => setJt([...jtChips, jtDraft], "")}
              blurOnSubmit={false}
              placeholder={jtChips.length ? "" : disabled ? "（未填）" : "輸入或點選"}
              placeholderTextColor={c.textMuted}
              accessibilityLabel="新增職稱"
              autoCorrect={false}
              returnKeyType="done"
              style={[type.body, { flexGrow: 1, flexBasis: 80, minWidth: 80, height: 26, paddingVertical: 0, ...(jtDraft ? filledStyle : null), outlineStyle: "none" } as never]}
            />
          </View>
        </FieldBox>
      </View>
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
      {/* 職稱關聯詞（杜杜龍 2026-12-13 選 A 款＋D 款）：框正下方一列可左右滑的「＋ 建議」膠囊，點一下就加入；不蓋住任何欄位。 */}
      {jtFocus && !disabled && jtSug.length ? <SugChipRow title={jtDraft.trim() ? "建議職稱（點一下加入）" : "熱門職稱（點一下加入）"} items={jtSug} onPick={(x) => setJt([...jtChips, x], "")} /> : null}
    </>
  );
}

/**
 * 名字建議（杜杜龍 2026-12-13 選第 1 款）：同職稱的 D 款膠囊列，排在「這一排兩格」正下方整列寬；點一下填入（換掉原本的字）。
 * 何時跳出（杜杜龍 2026-12-13 晚上，取代「上手鑽石／會後會一點就先列建議」）：上手白金、上手鑽石、會後會小組白金領導人一律要先打字才跳出，
 * 而且只列「名字裡有打的字」的建議（不列沒有關聯的名字）；會後會打字後同中心的仍排最前面。系統＝一點就跳。
 */
const sugNorm = (x: string) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
function NameSug({ value, pool, label, onPick, center = "" }: { value: string; pool: Pool; label: string; onPick: (v: string) => void; plat?: string; center?: string }) {
  const typed = !!value.trim();
  const open = pool === "education_system";
  const extra = pool === "after_meeting_group" && typed && center.trim() ? `center=${encodeURIComponent(center.trim())}` : "";
  const q = sugNorm(value);
  const list = useSuggestions(value, pool, true, open, extra).filter((x) => !AMG_TERMS.includes(x.trim()) && x !== value.trim() && (open || sugNorm(x).includes(q)));
  // 「你是指 X 嗎？」（杜杜龍 2026-12-13）：停手 0.6 秒後問一次，只差一個字（或空白、全形半形）的既有寫法另起一列提醒。
  const [slow, setSlow] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSlow(open ? "" : value.trim()), 600);
    return () => clearTimeout(t);
  }, [value, open]);
  const near = (useApi<string[]>([...sugNorm(slow)].length >= 2 && !AMG_TERMS.includes(slow) ? `/me/vocab/near?pool=${pool}&q=${encodeURIComponent(slow)}` : null).data ?? []).filter((x) => x !== value.trim() && slow === value.trim());
  const rest = list.filter((x) => !near.includes(x));
  if (!typed && !open) return null;
  return (
    <>
      {near.length ? <SugChipRow title={`你是指這位${label}嗎？（點一下改用，避免同一個人有兩種寫法）`} items={near} onPick={onPick} /> : null}
      {rest.length ? <SugChipRow title={`建議${label}（點一下填入）`} items={rest} onPick={onPick} /> : null}
    </>
  );
}

export function MemberFields({
  vals: v,
  start,
  onChange,
  name,
  avatarUrl,
  rankOptions,
  hglobalSystems,
  amgLabel = "會後會小組白金領導人",
  showAmway = true,
  amway,
  bad = [],
  tags = {},
  sysWarn,
  readOnly,
  stack,
  onLift,
}: {
  vals: MemberVals;
  /** 原本（已儲存）的值：判斷會後會是否跟著上手白金、取消「無」時的還原。 */
  start: MemberVals;
  onChange: (patch: Partial<MemberVals>) => void;
  /** 登入名稱（2026-12-12 起已是本名）：只用在沒有頭像時的第一個字。 */
  name: string;
  avatarUrl?: string | null;
  rankOptions: { value: string; label: string }[];
  /** 哪些系統算寰宇；不給就向伺服器讀（GET /me/central-profile）。讀不到就不鎖中心。 */
  hglobalSystems?: string[];
  amgLabel?: string;
  /** false＝非 Amway 會員：只剩姓名、職稱與 extra。 */
  showAmway?: boolean;
  /** 「非 Amway 會員」勾勾（放在姓名那一列右上角，兩邊都顯示；沒給 onToggle＝鎖住不能改，例如代填時中央還沒開放）。 */
  amway?: { nonAmway: boolean; onToggle?: () => void };
  bad?: MemberKey[];
  tags?: Partial<Record<MemberKey, string>>;
  /** 自訂系統含寰宇中心名稱時的提醒（只在選「其他」時顯示）。 */
  sysWarn?: string | null;
  readOnly?: boolean;
  /** 一欄由上往下排（至尊模式頁）。 */
  stack?: boolean;
  /** 有建議清單浮出來時通知外層（外層要把自己提到最上層）。 */
  onLift?: (on: boolean) => void;
}) {
  const { c } = useTheme();
  const filledStyle = useFilledStyle();
  const set = (k: MemberKey) => (x: string) => onChange({ [k]: x });
  const centers = useApi<string[]>("/centers");
  const sysTerms = useApi<string[]>("/me/vocab?pool=education_system&q=");
  const prof = useApi<{ hglobalSystems: string[] }>(hglobalSystems ? null : "/me/central-profile");
  const hgList = hglobalSystems ?? prof.data?.hglobalSystems ?? [];
  const isHg = (x: string) => !hgList.length || (!!x.trim() && x.trim() !== NONE && hgList.some((h) => nrm(h) === nrm(x)));

  // 勾「無」之前的內容：取消勾選時還原（杜杜龍 2026-12-10）。沒有記錄就用原本儲存的值（不是「無」的話）。
  const memo = useRef<Partial<MemberVals>>({});
  const before = (k: MemberKey, noneVal: string) => {
    const m = memo.current[k];
    if (m !== undefined) return m;
    return start[k].trim() === noneVal ? "" : start[k];
  };

  // 獎銜
  const rankNone = v.rank === "none";
  const rankOpts: Opt[] = [{ key: "", label: "（未填）" }, ...rankOptions.filter((o) => o.value !== "none").map((o) => ({ key: o.value, label: shortRank(o.label) }))]; // 選單直接用英文簡稱取代中文全名（全球獎銜→GAR、創辦人→F.、執行專才鑽石→EDC）
  const rankShown = rankNone ? "無" : v.rank ? shortRank(rankOptions.find((o) => o.value === v.rank)?.label ?? v.rank) : "（未填）";
  // 系統、中心
  const sysList = sysTerms.data ?? [];
  const sysVal = v.system.trim();
  const sysNone = sysVal === NONE;
  const systemHg = isHg(sysVal);
  const centerNone = v.center.trim() === NONE;
  const centerOpts: Opt[] = [{ key: "", label: "（未填）" }, ...[...new Set([...(centers.data ?? []), ...(v.center && !centerNone ? [v.center] : [])])].map((x) => ({ key: x, label: centerTitle(x) }))];
  const [sysOtherPick, setSysOtherPick] = useState<boolean | null>(null);
  const sysOther = !sysNone && (sysOtherPick ?? (!!sysVal && !!sysList.length && !sysList.includes(sysVal)));
  const sysOpts: Opt[] = [{ key: "", label: "（未填）" }, ...sysList.map((x) => ({ key: x, label: x })), { key: OTHER, label: "其他" }];
  /** 換系統時中心連動：非寰宇（含「無」）中心自動「無」（先記住原本的中心）；回到寰宇時還原原本的中心。 */
  const setSystem = (x: string) => {
    const t = x.trim();
    if (!hgList.length) return onChange({ system: x });
    if (isHg(t)) return onChange({ system: x, center: v.center.trim() === NONE ? before("center", NONE) : v.center });
    if (v.center.trim() && v.center.trim() !== NONE) memo.current.center = v.center;
    onChange({ system: x, center: t ? NONE : "" });
  };
  const toggleNone = (k: "rank" | "system" | "center") => {
    const noneVal = k === "rank" ? "none" : NONE;
    const on = v[k].trim() === noneVal;
    if (on) {
      const back = before(k, noneVal);
      if (k === "system") {
        setSysOtherPick(null);
        setSystem(back);
      } else onChange({ [k]: back });
      return;
    }
    if (v[k].trim()) memo.current[k] = v[k];
    if (k === "system") {
      setSysOtherPick(false);
      setSystem(NONE);
    } else onChange({ [k]: noneVal });
  };

  // 職稱標籤（共用模組 JobTitleField；這裡只記「正在打字」讓表單往上挪）
  const [jtFocus, setJtFocus] = useState(false);

  // 會後會跟著上手白金
  const amgTerm = AMG_TERMS.includes(v.amg.trim()) ? v.amg.trim() : null;
  const [amgFollow, setAmgFollow] = useState(!start.amg.trim() || start.amg.trim() === start.plat.trim());
  // 上手鑽石「同上」（杜杜龍 2026-12-10）：勾了＝上手鑽石存成和上手白金一樣的內容、輸入框鎖住，改上手白金會一起變；取消勾選還原勾之前的內容。
  const [diamSame, setDiamSame] = useState(!!start.diam.trim() && start.diam.trim() === start.plat.trim());
  const setPlat = (x: string) => onChange({ plat: x, ...(amgFollow ? { amg: x } : {}), ...(diamSame ? { diam: x } : {}) });
  const toggleDiamSame = () => {
    Keyboard.dismiss();
    if (diamSame) {
      setDiamSame(false);
      const back = memo.current.diam;
      onChange({ diam: back !== undefined ? back : start.diam.trim() === start.plat.trim() ? "" : start.diam });
      return;
    }
    memo.current.diam = v.diam;
    setDiamSame(true);
    onChange({ diam: v.plat });
  };
  const setAmgText = (x: string) => (setAmgFollow(false), onChange({ amg: x }));
  const toggleAmg = (t: string) => {
    Keyboard.dismiss();
    if (amgTerm === t) {
      const back = memo.current.amg;
      if (back === undefined || back.trim() === v.plat.trim()) {
        setAmgFollow(true);
        onChange({ amg: v.plat });
      } else onChange({ amg: back });
      return;
    }
    if (!amgTerm) memo.current.amg = v.amg;
    setAmgFollow(false);
    onChange({ amg: t });
  };

  // 加入年份：沿用原本的月日，沒有就 1 月 1 日；今年不超過今天。
  const jm = /^\d{4}-(\d{2})-(\d{2})$/.exec(v.join);
  const jy = v.join.slice(0, 4);
  const thisYear = new Date().getFullYear();
  // 加入年份選單（杜杜龍 2026-12-12 取消 2026-12-10「不列最近 12 年」）：從今年開始往前到 1900 年，今年也可以選（新加入的會員）。
  const yearOpts: Opt[] = [{ key: "", label: "（不填）" }, ...Array.from({ length: thisYear - 1900 + 1 }, (_, j) => ({ key: String(thisYear - j), label: j ? `${thisYear - j}年（年資${j}年）` : `${thisYear}年（今年）` }))];
  const setYear = (y: string) => {
    if (!y) return onChange({ join: "" });
    const m = jm ? Number(jm[1]) : 1;
    const d = jm ? Math.min(Number(jm[2]), daysIn(Number(y), m)) : 1;
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    let x = `${y}-${pad2(m)}-${pad2(d)}`;
    if (x > today) x = y === today.slice(0, 4) ? today : `${y}-01-01`;
    onChange({ join: x });
  };

  // 建議清單
  type SK = "plat" | "diam" | "amg" | "system";
  const [focusKey, setFocusKey] = useState<SK | null>(null);
  const focusOn = (k: SK) => (f: boolean) => setFocusKey((cur) => (f ? k : cur === k ? null : cur));
  const POOL: Record<SK, Pool> = { plat: "upline_platinum", diam: "upline_diamond", amg: "after_meeting_group", system: "education_system" };
  const SUG_LABEL: Record<SK, string> = { plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人", system: "系統" };
  /** 這一排兩格裡有一格正在打字，就在這一排正下方放它的建議膠囊列（整列寬）。 */
  const sugRow = (keys: SK[]) => {
    const k = focusKey && keys.includes(focusKey) ? focusKey : null;
    if (!k || (k === "amg" && amgTerm) || (k === "diam" && diamSame)) return null;
    return <NameSug key={k} value={v[k]} pool={POOL[k]} label={SUG_LABEL[k]} plat={k === "diam" ? v.plat : ""} center={k === "amg" && systemHg && !centerNone ? v.center : ""} onPick={(x) => (k === "plat" ? setPlat(x) : k === "amg" ? setAmgText(x) : k === "system" ? setSystem(x) : set(k)(x), setFocusKey(null))} />;
  };
  const lift = !!focusKey || jtFocus;
  useEffect(() => onLift?.(lift), [lift]); // eslint-disable-line react-hooks/exhaustive-deps

  // 姓名
  // 只顯示本名（杜杜龍 2026-12-12：暱稱只在背景建檔到會員中心，本站畫面永久不顯示）；沒填就顯示「請填寫真實姓名」。
  const [failed, setFailed] = useState(false);
  const isBad = (k: MemberKey) => bad.includes(k);

  const nonAmwayBox = (
        <Pressable onPress={amway?.onToggle} disabled={!amway?.onToggle} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: !!amway?.nonAmway, disabled: !amway?.onToggle }} accessibilityLabel="非 Amway 會員" style={[styles.nonAmway, stack ? [styles.nonAmwayRow, { borderColor: c.border, backgroundColor: c.surface }] : null, { opacity: amway?.onToggle ? 1 : 0.45 }]}>
          <Icon name={amway?.nonAmway ? "checkbox" : "square-outline"} size={22} color={amway?.nonAmway ? c.accentText : c.textMuted} />
          {/* 文字分兩行「非 Amway／會員」置中，讓出姓名的寬度（杜杜龍 2026-12-11）。 */}
          <Text numberOfLines={2} style={{ fontWeight: "800", fontSize: stack ? 15 : 13, lineHeight: stack ? 20 : 16, color: c.text, textAlign: "center" }}>{stack ? "非 Amway 會員" : "非 Amway\n會員"}</Text>
        </Pressable>
  );
  return (
    <View pointerEvents={readOnly ? "none" : "auto"} style={[{ gap: space.sm }, readOnly ? { opacity: stack ? 0.55 : 0.35 } : null]} accessibilityState={{ disabled: !!readOnly }}>
      <View style={[styles.card, { borderColor: isBad("legal") ? c.warning : c.border, borderWidth: isBad("legal") ? 2 : 1, backgroundColor: isBad("legal") ? c.warningSoft : c.surface }]}>
        {avatarUrl && !failed ? (
          <Image source={{ uri: avatarUrl }} onError={() => setFailed(true)} style={[styles.av, { backgroundColor: c.surfaceMuted }]} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.av, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
            <AppText variant="headline" style={{ color: c.accentText }}>{(v.legal || name).trim().slice(0, 1) || "?"}</AppText>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* 真實姓名一開始就是可以直接打字的欄位（杜杜龍 2026-12-12：和上手白金一樣，不用先按修改圖示）。 */}
          <AppText variant="caption" tone="muted">真實姓名</AppText>
          <TextInput value={v.legal} onChangeText={(x) => set("legal")(x.slice(0, 50))} placeholder="請填寫真實姓名" placeholderTextColor={c.textMuted} accessibilityLabel="真實姓名" style={[type.headline, styles.nameInput, v.legal ? filledStyle : null]} />
        </View>
        {/* 「非 Amway 會員」勾勾放在姓名同一列的右上角（杜杜龍 2026-12-10）；一欄直排（至尊模式頁）時改到姓名下面獨立一列，姓名才不會被擠成一個字（杜杜龍 2026-12-12）。 */}
        {stack ? null : nonAmwayBox}
      </View>
      {stack ? nonAmwayBox : null}
      {/* 職稱：獨立一整列，放在姓名下方第一列（杜杜龍 2026-12-10）。 */}
      <JobTitleField value={v.title} onChange={(t) => onChange({ title: t })} onFocusChange={setJtFocus} />
      {showAmway ? (
        <>
          {/* 一排兩格；哪一格在打字，建議膠囊列就排在那一排正下方整列寬（杜杜龍 2026-12-13 選第 1 款）。 */}
          <InCol.Provider value>
            <View style={[styles.row, stack ? { flexDirection: "column" } : null]}>
              <View style={[styles.col, styles.colLeft, stack ? styles.colStack : null]}>
                {/* 加入年份放在獎銜上面（杜杜龍 2026-12-10）。 */}
                <PickBox label="加入安麗年份" tag={tags.join} bad={isBad("join")} value={jy} options={yearOpts} onChange={setYear} shown={jy ? `${jy}年` : "（未填）"} />
              </View>
              <View style={[styles.col, styles.colRight, stack ? styles.colStack : null]}>
                <NameBox label="上手白金" bad={isBad("plat")} value={v.plat} onChange={setPlat} onFocusChange={focusOn("plat")} />
              </View>
            </View>
            {sugRow(["plat"])}
            <View style={[styles.row, stack ? { flexDirection: "column" } : null]}>
              <View style={[styles.col, styles.colLeft, stack ? styles.colStack : null]}>
                <PickBox label="獎銜" tag={tags.rank} bad={isBad("rank")} value={rankNone ? "" : v.rank} options={rankOpts} onChange={set("rank")} disabled={rankNone} shown={rankShown} none={{ on: rankNone, onToggle: () => toggleNone("rank") }} />
              </View>
              <View style={[styles.col, styles.colRight, stack ? styles.colStack : null]}>
                <NameBox label="上手鑽石" bad={isBad("diam")} value={diamSame ? v.plat.trim() || "無" : v.diam} disabled={diamSame} shownDisabled={diamSame} onChange={set("diam")} onFocusChange={focusOn("diam")} right={<TermCheck text="同上" on={diamSame} onToggle={toggleDiamSame} />} />
              </View>
            </View>
            {sugRow(["diam"])}
            <View style={[styles.row, stack ? { flexDirection: "column" } : null]}>
              <View style={[styles.col, styles.colLeft, stack ? styles.colStack : null]}>
                <PickBox
                  label="系統"
                  tag={tags.system}
                  bad={isBad("system")}
                  value={sysNone ? "" : sysOther ? OTHER : v.system}
                  options={sysOpts}
                  onChange={(k) => (setSysOtherPick(k === OTHER), setSystem(k === OTHER ? "" : k))}
                  disabled={sysNone}
                  shown={sysNone ? "無" : sysOther ? "其他" : v.system || "（未填）"}
                  none={{ on: sysNone, onToggle: () => toggleNone("system") }}
                />
                {sysOther ? (
                  // 系統選「其他」：中心那格換成自訂系統輸入。
                  <NameBox label="自訂系統" bad={isBad("system")} value={v.system} onChange={setSystem} onFocusChange={focusOn("system")} placeholder="請輸入系統名稱" />
                ) : (
                  <PickBox
                    label="中心"
                    tag={tags.center}
                    bad={isBad("center")}
                    value={centerNone || !systemHg ? "" : v.center}
                    options={centerOpts}
                    onChange={set("center")}
                    disabled={centerNone || !systemHg}
                    shown={!systemHg ? (sysVal ? "無" : "先選系統") : centerNone ? "無" : v.center ? centerTitle(v.center) : "（未填）"}
                    none={{ on: !systemHg ? !!sysVal : centerNone, disabled: !systemHg, onToggle: () => toggleNone("center") }}
                  />
                )}
              </View>
              <View style={[styles.col, styles.colRight, stack ? styles.colStack : null]}>
                <NameBox
                  label={amgLabel}
                  bad={isBad("amg")}
                  height={BOX_H * 2 + space.sm}
                  value={amgTerm ? amgTerm : v.amg}
                  shownDisabled={!!amgTerm} // 勾「無／不固定」時框裡顯示同樣的字、灰色不能改（杜杜龍 2026-12-10）
                  onChange={setAmgText}
                  disabled={!!amgTerm}
                  placeholder="預設同上手白金"
                  onFocusChange={focusOn("amg")}
                  right={
                    <View style={{ flexDirection: "row", gap: space.md }}>
                      {AMG_TERMS.map((t) => (
                        <TermCheck key={t} text={t} on={amgTerm === t} onToggle={() => toggleAmg(t)} />
                      ))}
                    </View>
                  }
                />
              </View>
            </View>
            {sugRow(["amg", "system"])}
          </InCol.Provider>
          {sysOther && sysWarn ? (
            <AppText variant="caption" style={{ color: c.warning, fontWeight: "800" }} accessibilityLiveRegion="polite">
              {sysWarn}
            </AppText>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/**
 * 會員基本資料上拉面板（杜杜龍 2026-12-10：代填面板與會員自己的面板必須一模一樣）：
 * EditSheet（取消在左、儲存在右，有改動沒存會詢問、上一頁也會攔）＋ MemberFields。沒有其他東西（不放訊息通知、完整版會員中心）。
 */
/** 這個人的身分（杜杜龍 2026-12-10）：已註冊會員／已註冊已綁定（會員帳號綁定了上台者名字）／非會員（只是上台者名字）。 */
export type MemberStatus = "member" | "bound" | "guest";
const STATUS_INFO: Record<MemberStatus, { icon: string; text: string; tone: "accent" | "info" | "muted" }> = {
  member: { icon: "person-circle-outline", text: "已註冊會員", tone: "info" },
  bound: { icon: "link-outline", text: "上台者", tone: "accent" },
  guest: { icon: "person-outline", text: "非會員上台者", tone: "muted" },
};
/** 面板上方的身分標示：圖示＋文字（只有超級管理員打開的代填／預設資料面板會傳；會員自己的面板不顯示）。用共用 OutlinePill。 */
export function MemberStatusTag({ status }: { status: MemberStatus }) {
  const info = STATUS_INFO[status];
  return <OutlinePill keep icon={info.icon} text={info.text} tone={info.tone === "info" ? "text" : info.tone} label={`身分：${info.text}`} />;
}

/** couple：要查夫妻綁定的人（只有超級管理員打開、有身分標示時才查；杜杜龍 2026-12-11：膠囊旁顯示「與誰綁定夫妻」，點了解除）。 */
export function MemberEditSheet({ onClose, onSave, onEdit, dirty, busy, error, loading, status, couple, selfCouple, after, ...fields }: Parameters<typeof MemberFields>[0] & { onClose: () => void; onSave: () => void; /** 鎖住（淡色、不能改）時的「編輯」鈕；見 EditSheet。 */ onEdit?: () => void; dirty: boolean; busy?: boolean; error?: string | null; loading?: boolean; status?: MemberStatus; couple?: { name: string; legalName?: string | null; memberId?: string | null }; /** 會員自己的面板：顯示自己的夫妻膠囊（只能看）。 */ selfCouple?: boolean; /** 欄位下方另外加的內容（例如非會員上台者的「其他寫法」）。 */ after?: ReactNode }) {
  return (
    <EditSheet title="" onClose={onClose} onSave={onSave} onEdit={onEdit} dirty={dirty} busy={busy} error={error} saveLabel="儲存">
      {status ? (
        <PillRow style={styles.statusRow}>
          <MemberStatusTag status={status} />
          {couple ? <CoupleTag name={couple.name} legalName={couple.legalName} memberId={couple.memberId} /> : null}
        </PillRow>
      ) : selfCouple ? (
        <PillRow style={styles.statusRow}>
          <SelfCoupleTag />
        </PillRow>
      ) : null}
      <View style={{ marginTop: status ? 0 : -space.sm }}>{loading ? <AppText tone="muted">讀取中…</AppText> : <MemberFields {...fields} />}</View>
      {after && !loading ? <View style={{ marginTop: space.sm }}>{after}</View> : null}
    </EditSheet>
  );
}


const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  statusRow: { marginTop: -space.sm, marginBottom: space.sm },
  col: { flex: 1, minWidth: 0, gap: space.sm },
  // 左欄（年份、獎銜、系統、中心）縮短、右欄（上手白金、上手鑽石、會後會）加寬：左 4 比右 5（杜杜龍 2026-12-10）。
  colLeft: { flex: 4 },
  colRight: { flex: 5 },
  // 一欄直排（至尊模式頁）：高度照內容。不可以寫 flex: 0——網頁上會變成高度 0，左右兩組欄位疊在同一個位置（杜杜龍 2026-12-12 回報）。
  colStack: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", width: "100%" },
  nonAmwayRow: { alignSelf: "stretch", justifyContent: "flex-start", gap: 8, minHeight: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  boxCol: { flexDirection: "column", alignItems: "stretch", justifyContent: "space-around" },
  inputCol: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", height: 34 },
  nameInput: { minHeight: 36, paddingHorizontal: 0, paddingVertical: 2 },
  box: { height: BOX_H, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 10, paddingTop: 5 },
  lblRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 15, flexShrink: 0 },
  lbl: { fontSize: 12, lineHeight: 15 },
  tag: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 5, flexShrink: 0 },
  boxBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0 },
  input: { flex: 1, minWidth: 0, paddingVertical: 0, height: 30 },
  card: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md },
  av: { width: 44, height: 44, borderRadius: 22 },
  item: { minHeight: 48, paddingHorizontal: space.md, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth },
  sug: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden", ...({ boxShadow: "0 6px 18px rgba(0,0,0,0.18)" } as object) },
  float: { position: "absolute", left: -1, right: -1 },
  opt: { minHeight: 32, paddingVertical: 4, paddingHorizontal: space.md, justifyContent: "center" },
  nonAmway: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 44, alignSelf: "flex-start", flexShrink: 0 },
  check: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 40 },
  chips: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, minWidth: 0 },
  jtSugRow: { gap: 8, paddingVertical: 2 },
  sugArrow: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  jtSug: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 36, borderWidth: 1.5, borderRadius: 999, paddingLeft: 8, paddingRight: 12 },
  jtChip: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 999, paddingLeft: 8, paddingRight: 4, paddingVertical: 1, maxWidth: "100%" },
});
