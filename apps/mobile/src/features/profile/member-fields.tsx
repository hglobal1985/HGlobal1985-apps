import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ElementRef, type ReactNode } from "react";
import { CoupleTag, SelfCoupleTag } from "@/features/couples/couple-tag";
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type HostInstance, type ViewStyle } from "react-native";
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
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { emailFormatOk, emailTypoHint, realEmail } from "../../../../launch/src/contract/email";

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
 * 必填規則（模組唯一一份；杜杜龍 2026-12-14 最新）：安麗事業經營者全部必填（含職業/職稱）；安麗會員消費者只要真實姓名、加入年份、上手白金、上手鑽石、如何得知此 App；非安麗會員全部選填。
 * 後端 central-member.ts 的 profileGaps（自動彈出提醒）要跟這裡一致。
 * 中心只有系統是寰宇才需要填（非寰宇會自動「無」）。hglobalSystems 讀不到時中心一律要填。
 */
export function memberMissing(v: MemberVals, opts: { amway: boolean; hglobalSystems: string[]; /** 勾了「安麗新朋友」（串接指令 2026-12-14.1）：unknown＝專用值「不知道」、referral＝「如何得知此 App？」目前的選項。 */ newcomer?: { unknown: string; referral: string } | null; /** 選的選項要補充說明（朋友介紹、Line群組）時：needed＝要填、detail＝目前內容。 */ refDetail?: { needed: boolean; detail: string; /** 「如何得知此 App？」本身必填（杜杜龍 2026-12-14：三種身份都必填）＋目前的選項。 */ required?: boolean; value?: string } | null; /** 目前的 Email（表單上的值）；不給＝這個表單沒有 Email 欄（例如代填面板），不檢查。 */ email?: string | null }): MissKey[] {
  const out: MissKey[] = [];
  // Email 有填但格式不對：三種身份都擋下（選填也不能存錯的）。
  const badFormat = opts.email !== undefined && !!(opts.email ?? "").trim() && !emailFormatOk(opts.email ?? "");
  if (badFormat) out.push("email");
  // 非安麗會員：全部選填（杜杜龍 2026-12-14），什麼都不必填。
  if (!opts.amway) return out;
  if (!v.legal.trim()) out.push("legal");
  // 補充說明（哪一位朋友／哪一個群組）：三種身份都選填（杜杜龍 2026-12-14 晚，取代同日稍早的必填）。
  const refMiss = !!opts.refDetail?.required && !(opts.refDetail.value ?? "").trim();
  if (refMiss) out.push("ref");
  const sys = v.system.trim();
  const nc = opts.newcomer;
  // 中心只有系統是寰宇或「不知道」時要填（其他系統自動「無」）。
  const hg = !opts.hglobalSystems.length || (!!sys && sys !== NONE && (sys === (nc?.unknown ?? UNKNOWN) || opts.hglobalSystems.some((h) => nrm(h) === nrm(sys))));
  // 安麗會員消費者：加入年份、上手白金、上手鑽石（系統、中心已隱藏，杜杜龍 2026-12-14）；安麗事業經營者：全部必填，職業/職稱也是。
  for (const k of (nc ? ["join", "plat", "diam"] : ["title", "join", "rank", "system", "plat", "diam", "amg"]) as MemberKey[]) if (!v[k].trim()) out.push(k);
  if (!nc && hg && !v.center.trim()) out.push("center");
  // Email（杜杜龍 2026-12-20）：安麗事業經營者必填，格式要對、不能是 Apple 代轉信箱；其他兩種身份選填。後端 profileGaps 一致。
  if (!nc && !badFormat && opts.email !== undefined && !realEmail(opts.email)) out.push("email");
  // 「如何得知此 App？」本身只有安麗新朋友必填（中央 newcomer.fields）；其他狀態和職稱一樣可不填。
  if (nc && !nc.referral.trim() && !refMiss) out.push("ref");
  return out;
}
/** 會員身份（杜杜龍 2026-12-14 三選一）。 */
export type Identity = "amway" | "newcomer" | "non";
// 身份名稱（杜杜龍 2026-12-14 改名：安麗會員→安麗事業經營者、安麗新朋友→安麗會員消費者；程式代號 amway／newcomer 不變）。
const ID_LABEL: Record<Identity, string> = { amway: "安麗事業經營者", newcomer: "安麗會員消費者", non: "非安麗會員" };
/** 必填沒填的欄位代號：會員資料欄位＋「如何得知此 App？」（ref）。 */
export type MissKey = MemberKey | "ref" | "refDetail" | "email";

/** 欄位中文名稱（儲存時紅字列出哪些沒填，杜杜龍 2026-12-12）。amg 的名稱以中央給的為準，呼叫端可覆蓋。 */
export const MEMBER_KEY_LABEL: Record<MissKey, string> = { email: "Email", ref: "如何得知此 App？", refDetail: "哪一位朋友／哪一個群組", legal: "真實姓名", title: "職業/職稱", rank: "我的獎銜", system: "系統", center: "中心", plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人", join: "加入安麗年份" };

const NONE = "無";
/** 專用值「不知道」（安麗新朋友用；以中央 newcomer.unknown_value 為準，這只是讀不到時的備用）。 */
const UNKNOWN = "不知道";
const OTHER = "__other__";
/** 下拉欄位沒選時的提示字（杜杜龍 2026-12-14 模擬圖：「（未填）」會被擠成兩行，改成「請選擇」）。 */
const PICK_PH = "請選擇";
const AMG_TERMS = ["無", "不固定"];
const BOX_H = 54;
const pad2 = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
const nrm = (x: string) => x.trim().toLowerCase();

/** 放在左右直欄裡的框：高度固定、不被拉長。 */
const InCol = createContext(false);
type Opt = { key: string; label: string; danger?: boolean };

/** 框內左上角的小欄名（可帶橘色小標籤：通過／審核中／變更需再重新審核）＋內容。bad＝必填沒填，橘框淡橘底。 */
export function FieldBox({ label, tag, children, onPress, accessibilityLabel, flex = 1, height, column, float, grow, focused, bad, corner, foot }: { label: string; tag?: string; children: ReactNode; onPress?: () => void; accessibilityLabel?: string; flex?: number; height?: number; column?: boolean; float?: ReactNode; grow?: boolean; focused?: boolean; bad?: boolean; /** 欄名同一列最右邊的小勾選（無／同上／不知道）。 */ corner?: ReactNode; /** 框內最下面一行（一列三格太窄時「不知道」放這裡，杜杜龍 2026-12-14 模擬圖）。 */ foot?: ReactNode }) {
  const { c } = useTheme();
  const inCol = useContext(InCol);
  const tagPill = tag ? (
    <View style={[styles.tag, { backgroundColor: c.warningSoft, borderColor: c.warning }]}>
      <Text numberOfLines={1} style={{ color: c.warning, fontSize: 11, fontWeight: "800", lineHeight: 13 }}>{tag}</Text>
    </View>
  ) : null;
  const body = (
    <>
      <View style={styles.lblRow}>
        <Text numberOfLines={1} style={[styles.lbl, { color: c.textMuted, flexShrink: 1 }]}>
          {label}
        </Text>
        {corner ? <View style={{ marginLeft: "auto" }}>{corner}</View> : null}
      </View>
      <View style={[styles.boxBody, column && styles.boxCol, grow ? { flex: 0, flexGrow: 1, flexShrink: 0, paddingTop: 2, alignItems: "flex-start" as const } : null]}>
        {children}
      </View>
      {foot}
      {float}
      {/* 審核標籤（通過／審核中）一律貼在外框上緣、欄名的正上方（杜杜龍 2026-12-14），不擠欄名那一列。 */}
      {tag ? <View pointerEvents="none" style={[styles.tagOnEdge, { backgroundColor: c.surface }]}>{tagPill}</View> : null}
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
      <TextInput {...NO_AUTOFILL} value={value} onChangeText={onChange} editable={!disabled && !!onChange} placeholder={placeholder ?? "請輸入"} placeholderTextColor={c.textMuted} keyboardType={numeric ? "number-pad" : "default"} inputMode={numeric ? "numeric" : undefined} accessibilityLabel={label} style={[type.body, styles.input, { ...(value ? filled : null), outlineStyle: "none" } as never]} />
    </FieldBox>
  );
}

/** 小勾選（無／不固定）。 */
function TermCheck({ text, on, onToggle, disabled, small }: { text: string; on: boolean; onToggle: () => void; disabled?: boolean; /** 放在欄名那一列（「不知道」）：小一號、不撐高框。 */ small?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onToggle} disabled={disabled} hitSlop={small ? { top: 10, bottom: 12, left: 10, right: 8 } : 6} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }} accessibilityLabel={text} style={[styles.check, small ? { minHeight: 18, gap: 2 } : null, { opacity: disabled ? 0.45 : 1 }]}>
      <Icon name={on ? "checkbox" : "square-outline"} size={small ? 17 : 22} color={on ? c.accentText : c.textMuted} />
      <Text style={{ fontWeight: "700", fontSize: small ? 12 : 15, lineHeight: small ? 16 : undefined, color: on ? c.accentText : c.text }}>{text}</Text>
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
function PickBox({ label, tag, value, options, onChange, none, shown, disabled, bad, corner, foot, height }: { label: string; tag?: string; value: string; options: Opt[]; onChange: (v: string) => void; none?: { on: boolean; onToggle: () => void; disabled?: boolean }; shown?: string; disabled?: boolean; bad?: boolean; corner?: ReactNode; foot?: ReactNode; height?: number }) {
  const { c } = useTheme();
  const fs = useFilledStyle();
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.key === value);
  const text = shown ?? (cur && value ? cur.label : PICK_PH);
  const filled = shown !== undefined ? shown !== PICK_PH : !!(cur && value);
  // 勾「無」帶出的「無」也算已填，一樣亮綠粗體（杜杜龍 2026-12-13）；只有「（未填）」「先選系統」這類提示字是灰色。
  const real = filled && text !== "先選系統";
  return (
    <>
      {/* 「無」勾選放在欄名那一行的右邊（杜杜龍 2026-12-14 模擬圖），下面整行留給內容，不會被擠成兩行。 */}
      <FieldBox label={label} tag={tag} bad={bad} corner={corner ?? (none ? <TermCheck small text="無" on={none.on} onToggle={none.onToggle} disabled={none.disabled} /> : undefined)} foot={foot} height={height} onPress={disabled ? undefined : () => setOpen(true)} accessibilityLabel={`${label}：${text}`}>
        <FitPickText text={text} color={!real ? c.textMuted : cur?.danger ? c.danger : fs.color} bold={real && !cur?.danger} />
        {disabled ? null : <Icon name="chevron-down" size={18} color={c.textMuted} />}
      </FieldBox>
      {open && !disabled ? (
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
/** 「如何得知此 App？」的選項圖示（代碼固定，名稱以中央 label 為準；沒見過的代碼用圓點）。 */
const REF_ICON: Record<string, ComponentProps<typeof Icon>["name"]> = { friend: "people-outline", line_group: "chatbubbles-outline", hglobal_site: "globe-outline", app_store: "logo-apple", play_store: "logo-google-playstore" };
export type ReferralProps = { value: string; detail: string; options: { value: string; label: string }[]; detailWhen: { option: string; label: string; suggest: string }[]; onChange: (p: { referral?: string; detail?: string }) => void; /** 不能改時的說明（灰色、不能按；例如已經是非安麗會員，會員中心還沒開放）。 */ locked?: string; /** 朋友名字是邀請連結自動帶入的（杜杜龍 2026-12-15）：欄位下方小字說明，名字被改掉就不顯示。 */ inviteNote?: string };

/** 綠色分段標題（安麗新朋友 C 款：基本資料／帶我認識安麗的人／我怎麼找到這個 App？）。 */
function SecTitle({ text, note, right }: { text: string; /** 標題右邊的橘色小字（例如「必填・單選」）。 */ note?: string; /** 靠右、強制同一列的東西（例如「準備中，敬請期待」膠囊）。 */ right?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={styles.sec}>
      <View style={[styles.secBar, { backgroundColor: c.accent }]} />
      <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 20, fontWeight: "800", color: c.accentText, flexShrink: 1 }}>{text}</Text>
      {note ? <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "700", color: c.warning }}>{note}</Text> : null}
      {right ? <View style={{ marginLeft: "auto", flexShrink: 1, minWidth: 0 }}>{right}</View> : null}
    </View>
  );
}

/**
 * 「我怎麼找到這個 App？」（單選，杜杜龍 2026-12-14 C 款）：一排三格的方塊；選了一個，其他變超淡（還是可以按，按了就換選、補充說明清掉）。
 * 選到需要補充的（朋友介紹、Line群組，依中央 detail_when）：被選的方塊移到第一排最左邊，輸入框直接放在它右邊同一列
 * （杜杜龍 2026-12-14 回報：原本蓋在第二排的輸入框在手機上被擋在下半段看不見），建議膠囊列接在這一列下面，其他方塊排在最後。
 * 建議做法同上手白金（朋友＝先列已註冊會員的名字）。
 */
/** 還沒開放選的選項（杜杜龍 2026-12-14）：灰色不能選，按了顯示備註。 */
const REF_SOON = new Set(["app_store", "play_store"]);
const REF_SOON_NOTE = "準備中，敬請期待";
/** 方塊裡的字：最多兩行，放不下自動縮小（最小 9）；量出寬度自己算（網頁不支援 adjustsFontSizeToFit）。 */
function TileText({ text, color, bold }: { text: string; color: string; bold?: boolean }) {
  const [w, setW] = useState(0);
  const max = 13;
  const units = [...text].reduce((n, ch) => n + (/[⺀-鿿＀-￯]/.test(ch) ? 1 : 0.58), 0) || 1;
  const one = w ? Math.floor((w - 2) / units) : max;
  const lines = one >= 11 ? 1 : 2;
  const u = (x: string) => [...x].reduce((n, ch) => n + (/[⺀-鿿＀-￯]/.test(ch) ? 1 : 0.58), 0);
  const longest = Math.max(...splitTwo(text).split("\n").map(u));
  const two = w ? Math.floor((w - 2) / Math.max(longest, 1)) : max;
  const size = Math.max(9, Math.min(max, lines === 1 ? one : two));
  // 換兩行時自己決定在哪裡斷（杜杜龍 2026-12-14 截圖「朋友介／紹」很難看）：有空白斷在空白，英文接中文斷在交界，否則從中間平分。
  const shown = lines === 1 ? text : splitTwo(text);
  return (
    <View style={{ alignSelf: "stretch", minWidth: 0 }} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      <Text numberOfLines={lines} ellipsizeMode="clip" adjustsFontSizeToFit minimumFontScale={0.5} {...FIT_NO_SCALE} style={{ fontSize: size, lineHeight: Math.round(size * 1.2), fontWeight: bold ? "800" : "700", color, textAlign: "center" }}>
        {shown}
      </Text>
    </View>
  );
}
/** 「準備中，敬請期待」黃色小膠囊（只寫這一句，杜杜龍 2026-12-14）；強制一行，放不下就縮小。 */
function SoonPill() {
  const { c } = useTheme();
  return (
    <View style={[styles.soonNote, { backgroundColor: c.warningSoft, borderColor: c.warning }]} accessibilityLiveRegion="polite">
      <Icon name="time-outline" size={13} color={c.warning} />
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} {...FIT_NO_SCALE} style={{ fontSize: 12, lineHeight: 16, fontWeight: "700", color: c.warning, flexShrink: 1 }}>
        {REF_SOON_NOTE}
      </Text>
    </View>
  );
}
function splitTwo(t: string): string {
  const x = t.trim();
  const sp = x.indexOf(" ");
  if (sp > 0) return `${x.slice(0, sp)}\n${x.slice(sp + 1).trim()}`;
  const m = /^([A-Za-z0-9]+)([^A-Za-z0-9].*)$/.exec(x) ?? /^([^A-Za-z0-9]+)([A-Za-z0-9].*)$/.exec(x);
  if (m) return `${m[1]}\n${m[2]}`;
  const ch = [...x];
  const h = Math.ceil(ch.length / 2);
  return `${ch.slice(0, h).join("")}\n${ch.slice(h).join("")}`;
}

/**
 * 「我怎麼找到這個 App？」（單選）：五個方塊強制同一列（杜杜龍 2026-12-14），圖示在上、字最多兩行、放不下自動縮小。
 * 選了一個，其他變超淡（還是可以按，按了就換選、補充說明清掉）。App Store、Play 商店先灰色不能選，按了顯示「準備中，敬請期待」。
 * 選到需要補充的（朋友介紹、Line群組，依中央 detail_when）：輸入框放在這一列正下方整列寬，建議膠囊列接在輸入框下面。
 * 建議做法同上手白金（朋友＝先列已註冊會員的名字）。
 */
function ReferralPick({ r, bad, badDetail, onFocusChange, onSoon }: { r: ReferralProps; bad?: boolean; badDetail?: boolean; onFocusChange: (on: boolean) => void; /** 按了還沒開放的選項＝true（「準備中」膠囊放在標題列右邊，由外層顯示）。 */ onSoon: (on: boolean) => void }) {
  const { c } = useTheme();
  const [focus, setFocusRaw] = useState(false);
  const setSoon = (x: string | null) => onSoon(!!x);
  const setFocus = (on: boolean) => (setFocusRaw(on), onFocusChange(on));
  const dw = r.detailWhen.find((d) => d.option === r.value);
  const pool = (dw?.suggest ?? "app_referral_friend") as "app_referral_friend";
  const q = sugNorm(r.detail);
  const sug = useSuggestions(r.detail, pool, focus && !!dw, pool !== "app_referral_friend").filter((x) => x !== r.detail.trim() && (!q || pool === "app_referral_friend" || sugNorm(x).includes(q))); // 朋友名單含讀音比對（同音字），不再用字面過濾
  const warn = bad && !r.value;
  // 原地再點一次已選的方塊＝取消選取（杜杜龍 2026-12-14）。
  // 外面包等寬的格子（styles.slot）：選中的方塊框比較粗，不包的話寬度會跟著框粗細變。
  const tile = (o: ReferralProps["options"][number]) => {
    const on = o.value === r.value;
    const off = REF_SOON.has(o.value) && !on;
    const faint = off || (!!r.value && !on);
    return (
      <View key={o.value} style={styles.slot}>
        <Pressable
          onPress={() => (Keyboard.dismiss(), off ? setSoon(o.label) : (setSoon(null), r.onChange(on ? { referral: "", detail: "" } : { referral: o.value, detail: "" })))}
          accessibilityRole="radio"
          accessibilityState={{ checked: on }} // 不能標 disabled：網頁版會整個不能按，就跳不出「準備中」提示
          accessibilityLabel={off ? `${o.label}（${REF_SOON_NOTE}）` : o.label}
          style={[styles.tile, { borderColor: on ? c.accent : warn && !off ? c.warning : c.border, borderWidth: on || (warn && !off) ? 2 : 1, backgroundColor: off ? c.surfaceMuted : on ? c.accentSoft : warn ? c.warningSoft : c.surface, opacity: off ? 0.45 : faint ? 0.28 : 1 }]}
        >
          <Icon name={REF_ICON[o.value] ?? "ellipse-outline"} size={18} color={on ? c.accentText : c.textMuted} />
          <TileText text={o.label} color={on ? c.accentText : c.text} bold={on} />
        </Pressable>
      </View>
    );
  };
  return (
    <>
      <View style={[styles.row, { gap: 6 }]}>{r.options.map(tile)}</View>
      {dw ? (
        <InCol.Provider value>
          <NameBox label={`${dw.label}（選填）`} value={r.detail} onChange={(t) => r.onChange({ detail: t.slice(0, 50) })} onFocusChange={setFocus} focused={focus} bad={badDetail} placeholder="請輸入" />
        </InCol.Provider>
      ) : null}
      {dw && r.inviteNote ? <Text style={[type.caption, { color: c.accentText }]}>{r.inviteNote}</Text> : null}
      {focus && dw && sug.length ? <SugChipRow title="建議（點一下填入）" items={sug} onPick={(x) => (r.onChange({ detail: x }), setFocus(false))} /> : null}
    </>
  );
}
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

function NameBox({ label, value, onChange, disabled, shownDisabled, right, onFocusChange, height, placeholder = "請輸入", sug, up = true, bad, corner, focused }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; /** 鎖住時仍顯示內容（變淡），例如上手鑽石「同上」。 */ shownDisabled?: boolean; right?: ReactNode; onFocusChange: (f: boolean) => void; height?: number; placeholder?: string; sug?: ReactNode; up?: boolean; bad?: boolean; corner?: ReactNode; focused?: boolean }) {
  const filled = useFilledStyle();
  return (
    <FieldBox label={label} bad={bad} corner={corner} focused={focused} height={height} column={!!height} float={sug ? <View style={[styles.float, up ? { bottom: "100%", marginBottom: 4 } : { top: "100%", marginTop: 4 }]}>{sug}</View> : null}>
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
export function JobTitleField({ value, onChange, onFocusChange, disabled, note, label = "職稱", bad }: { value: string; onChange: (v: string) => void; onFocusChange?: (on: boolean) => void; disabled?: boolean; note?: string; label?: string; /** 必填沒填（橘框）。 */ bad?: boolean }) {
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
        <FieldBox label={label} grow focused={jtFocus} bad={bad}>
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
            <TextInput {...NO_AUTOFILL}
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
 * 而且只列「名字裡有打的字」的建議，再補同音字／錯字的寫法（2026-12-15 方案 A，伺服器篩）；會後會打字後同中心的仍排最前面。系統＝一點就跳。
 */
const sugNorm = (x: string) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
function NameSug({ value, pool, label, onPick, center = "" }: { value: string; pool: Pool; label: string; onPick: (v: string) => void; plat?: string; center?: string }) {
  const typed = !!value.trim();
  const open = pool === "education_system";
  const extra = pool === "after_meeting_group" && typed && center.trim() ? `center=${encodeURIComponent(center.trim())}` : "";
  // 伺服器已只回「名字裡有打的字」的，再補同音字／錯字的寫法（杜杜龍 2026-12-15 方案 A，例：陳太榮→陳泰榮），這裡不再用字面過濾。
  const list = useSuggestions(value, pool, true, open, extra).filter((x) => !AMG_TERMS.includes(x.trim()) && x !== value.trim());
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

/** Email 欄位的參數（杜杜龍 2026-12-20）：value＝表單上的值；known＝系統已經拿到的真 Email（登入帶來的或已存的），有就先反灰鎖住。 */
export type EmailProps = { value: string; known: string; onChange: (v: string) => void; required: boolean };

/**
 * Email 欄位（杜杜龍 2026-12-20）：
 * - 系統已經拿到真的 Email（Google 登入信箱、已存的聯絡信箱）：反灰顯示，要按右邊「修改」才能改。
 * - 還沒拿到（Apple 隱藏信箱、LINE 沒給 Email）：直接顯示「請輸入 Email」輸入框。
 * - 安麗事業經營者必填（欄名「Email」），其他兩種身份選填（欄名「Email（選填）」）。
 * - 打錯常見網域（gmial.com…）時下面出現「你是不是要輸入 …？」，點一下就改好。
 */
function EmailField({ e, bad, onFocusChange }: { e: EmailProps; bad?: boolean; onFocusChange?: (on: boolean) => void }) {
  const { c } = useTheme();
  const filled = useFilledStyle();
  const [editing, setEditing] = useState(false);
  const locked = !editing && !!e.known && e.value.trim().toLowerCase() === e.known.trim().toLowerCase();
  const v = e.value.trim();
  const hint = !locked && v ? emailTypoHint(v) : null;
  const wrong = !locked && !!v && !emailFormatOk(v);
  const label = e.required ? "Email" : "Email（選填）";
  return (
    <View style={{ gap: 4 }}>
      <FieldBox
        label={label}
        bad={bad || wrong}
        corner={
          locked ? (
            <Pressable onPress={() => setEditing(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="修改 Email" style={[styles.reselect, { minHeight: 22, paddingHorizontal: 8, borderColor: c.accent, backgroundColor: c.surface }]}>
              <Icon name="create-outline" size={14} color={c.accentText} />
              <Text style={{ fontWeight: "800", fontSize: 13, lineHeight: 16, color: c.accentText }}>修改</Text>
            </Pressable>
          ) : null
        }
      >
        {locked ? (
          <Text numberOfLines={1} style={[type.body, styles.input, { color: c.textMuted, lineHeight: 30 }]} accessibilityState={{ disabled: true }}>
            {e.value}
          </Text>
        ) : (
          <TextInput
            {...NO_AUTOFILL}
            value={e.value}
            onChangeText={(x) => e.onChange(x.replace(/\s+/g, "").slice(0, 254))}
            onFocus={() => onFocusChange?.(true)}
            onBlur={() => onFocusChange?.(false)}
            autoFocus={editing}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            inputMode="email"
            placeholder="請輸入 Email"
            placeholderTextColor={c.textMuted}
            accessibilityLabel={label}
            style={[type.body, styles.input, { ...(e.value ? filled : null), outlineStyle: "none" } as never]}
          />
        )}
      </FieldBox>
      {wrong ? <AppText variant="caption" style={{ color: c.warning, fontWeight: "800" }}>Email 格式不正確</AppText> : null}
      {hint ? (
        <Pressable onPress={() => e.onChange(hint)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`改成 ${hint}`}>
          <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }}>你是不是要輸入 {hint}？（點一下改好）</AppText>
        </Pressable>
      ) : null}
    </View>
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
  nonAmwayLabel = "非安麗會員",
  newcomer,
  identity,
  email,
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
  bad?: MissKey[];
  tags?: Partial<Record<MemberKey, string>>;
  /** 自訂系統含寰宇中心名稱時的提醒（只在選「其他」時顯示）。 */
  sysWarn?: string | null;
  readOnly?: boolean;
  /** 一欄由上往下排（至尊模式頁）。 */
  stack?: boolean;
  /** 有建議清單浮出來時通知外層（外層要把自己提到最上層）。 */
  onLift?: (on: boolean) => void;
  /** 「非安麗會員」勾勾的文字（中央 non_amway_label，串接指令 2026-12-14.1 改名；不寫死）。 */
  nonAmwayLabel?: string;
  /**
   * 安麗新朋友（串接指令 2026-12-14.1，杜杜龍 2026-12-14 C 款）：給了才顯示勾勾（勾了「非安麗會員」時隱藏）。
   * on＝勾了：欄位改成三段（基本資料／帶我認識安麗的人／我怎麼找到這個 App？），獎銜、會後會隱藏（職業/職稱放最下面「其他資料」，2026-12-14）；
   * 上手白金、上手鑽石、系統、中心改有「不知道」勾選（unknown），藏起「無／同上」。
   */
  newcomer?: { on: boolean; onToggle?: () => void; unknown?: string; referral?: ReferralProps };
  /**
   * 選身份（杜杜龍 2026-12-14）：給了就不顯示姓名列右邊的兩個勾勾，改成「目前身份＋重選身份」按鈕；
   * ask＝一打開先顯示三選一（安麗會員／安麗新朋友／非安麗會員），選了才出現對應的欄位；nonLocked＝「非安麗會員」灰色不能選（代填時）。
   */
  identity?: { ask: boolean; onPick: (id: Identity) => void; nonLocked?: boolean };
  /** Email 欄位（杜杜龍 2026-12-20，會員自己的面板才給；代填面板不給＝不顯示）。放在真實姓名下面。 */
  email?: EmailProps;
}) {
  const { c } = useTheme();
  const filledStyle = useFilledStyle();
  const set = (k: MemberKey) => (x: string) => onChange({ [k]: x });
  const centers = useApi<string[]>("/centers");
  const sysTerms = useApi<string[]>("/me/vocab?pool=education_system&q=");
  const prof = useApi<{ hglobalSystems: string[] }>(hglobalSystems ? null : "/me/central-profile");
  const hgList = hglobalSystems ?? prof.data?.hglobalSystems ?? [];
  const isHg = (x: string) => !hgList.length || (!!x.trim() && x.trim() !== NONE && hgList.some((h) => nrm(h) === nrm(x)));
  // 安麗新朋友模式（串接指令 2026-12-14.1）；「不知道」以中央給的字為準。
  const nc = !!newcomer?.on && showAmway;
  const UNK = newcomer?.unknown || UNKNOWN;
  /** 中心可以選：系統是寰宇，或系統是「不知道」（中心可選中央清單或「不知道」）。 */
  const centerOpen = (x: string) => x.trim() === UNK || isHg(x);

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
  const rankShown = rankNone ? "無" : v.rank ? shortRank(rankOptions.find((o) => o.value === v.rank)?.label ?? v.rank) : PICK_PH;
  // 系統、中心
  const sysList = sysTerms.data ?? [];
  const sysVal = v.system.trim();
  const sysNone = sysVal === NONE;
  const systemHg = centerOpen(sysVal);
  const sysUnk = sysVal === UNK;
  const centerNone = v.center.trim() === NONE;
  const centerNoneByUser = useRef(false);
  const centerOpts: Opt[] = [{ key: "", label: "（未填）" }, ...[...new Set([...(centers.data ?? []), ...(v.center && !centerNone ? [v.center] : [])])].map((x) => ({ key: x, label: centerTitle(x) }))];
  const [sysOtherPick, setSysOtherPick] = useState<boolean | null>(null);
  const sysOther = !sysNone && !sysUnk && (sysOtherPick ?? (!!sysVal && !!sysList.length && !sysList.includes(sysVal)));
  const sysOpts: Opt[] = [{ key: "", label: "（未填）" }, ...sysList.map((x) => ({ key: x, label: x })), { key: OTHER, label: "其他" }];
  /** 換系統時中心連動：非寰宇（含「無」）中心自動「無」（先記住原本的中心）；回到寰宇時還原原本的中心。 */
  const setSystem = (x: string) => {
    const t = x.trim();
    if (!hgList.length) return onChange({ system: x });
    // 會員自己先勾的中心「無」（還沒選系統時直接勾，杜杜龍 2026-12-14）換系統時保留，不自動還原。
    if (centerOpen(t)) return onChange({ system: x, center: v.center.trim() === NONE && !centerNoneByUser.current ? before("center", NONE) : v.center });
    if (v.center.trim() && v.center.trim() !== NONE) memo.current.center = v.center;
    onChange({ system: x, center: t || centerNoneByUser.current ? NONE : "" });
  };
  const toggleNone = (k: "rank" | "system" | "center") => {
    if (k === "center") centerNoneByUser.current = v.center.trim() !== NONE;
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

  /** 「不知道」勾選（安麗新朋友）：勾了＝存「不知道」、框鎖住；取消＝還原勾之前的內容（同「無」）。 */
  const toggleUnknown = (k: "plat" | "diam" | "system" | "center") => {
    Keyboard.dismiss();
    if (v[k].trim() === UNK) {
      const back = before(k, UNK);
      if (k === "system") {
        setSysOtherPick(null);
        setSystem(back);
      } else onChange({ [k]: back });
      return;
    }
    if (v[k].trim()) memo.current[k] = v[k];
    setFocusKey(null);
    if (k === "system") {
      setSysOtherPick(false);
      setSystem(UNK);
    } else onChange({ [k]: UNK });
  };
  const unkCheck = (k: "plat" | "diam" | "system" | "center", disabled?: boolean) => <TermCheck small text={UNK} on={v[k].trim() === UNK} disabled={disabled} onToggle={() => toggleUnknown(k)} />;
  const [refFocus, setRefFocus] = useState(false);
  const [refSoon, setRefSoon] = useState(false);

  // 職稱標籤（共用模組 JobTitleField；這裡只記「正在打字」讓表單往上挪）
  const [jtFocus, setJtFocus] = useState(false);

  // 會後會跟著上手白金
  const amgTerm = AMG_TERMS.includes(v.amg.trim()) ? v.amg.trim() : null;
  const [amgFollow, setAmgFollow] = useState(!start.amg.trim() || start.amg.trim() === start.plat.trim());
  // 上手鑽石「同上」（杜杜龍 2026-12-10）：勾了＝上手鑽石存成和上手白金一樣的內容、輸入框鎖住，改上手白金會一起變；取消勾選還原勾之前的內容。
  const [diamSame, setDiamSame] = useState(!!start.diam.trim() && start.diam.trim() === start.plat.trim());
  // 安麗新朋友模式不連動會後會與「同上」（那兩個勾選在這個模式隱藏）。
  const setPlat = (x: string) => onChange({ plat: x, ...(amgFollow && !nc ? { amg: x } : {}), ...(diamSame && !nc ? { diam: x } : {}) });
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
  // 加入年份選單（杜杜龍 2026-12-12 取消 2026-12-10「不列最近 12 年」）：從今年開始往前到 1959 年（安麗創立那一年，杜杜龍 2026-12-14），今年也可以選（新加入的會員）。
  const AMWAY_FOUNDED = 1959;
  const yearOpts: Opt[] = [{ key: "", label: "（不填）" }, ...Array.from({ length: thisYear - AMWAY_FOUNDED + 1 }, (_, j) => ({ key: String(thisYear - j), label: j ? `${thisYear - j}年（等級${j}）` : `${thisYear}年（今年）` }))];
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
    if (!k || (k === "amg" && amgTerm) || (k === "diam" && diamSame && !nc) || v[k].trim() === UNK) return null;
    return <NameSug key={k} value={v[k]} pool={POOL[k]} label={SUG_LABEL[k]} plat={k === "diam" ? v.plat : ""} center={k === "amg" && systemHg && !centerNone ? v.center : ""} onPick={(x) => (k === "plat" ? setPlat(x) : k === "amg" ? setAmgText(x) : k === "system" ? setSystem(x) : set(k)(x), setFocusKey(null))} />;
  };
  const lift = !!focusKey || jtFocus || refFocus;
  useEffect(() => onLift?.(lift), [lift]); // eslint-disable-line react-hooks/exhaustive-deps

  // 姓名
  // 只顯示本名（杜杜龍 2026-12-12：暱稱只在背景建檔到會員中心，本站畫面永久不顯示）；沒填就顯示「請填寫真實姓名」。
  const [failed, setFailed] = useState(false);
  const isBad = (k: MissKey) => bad.includes(k);

  /** 姓名列右邊的勾勾（「非安麗會員」、上面再加「安麗新朋友」，杜杜龍 2026-12-14 C 款）；文字一律讀中央。 */
  const checkBox = (text: string, on: boolean, onToggle: (() => void) | undefined) => (
    <Pressable key={text} onPress={onToggle} disabled={!onToggle} hitSlop={4} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !onToggle }} accessibilityLabel={text} style={[styles.nonAmway, stack ? [styles.nonAmwayRow, { borderColor: c.border, backgroundColor: c.surface }] : newcomer ? { minHeight: 34 } : null, { opacity: onToggle ? 1 : 0.45 }]}>
      <Icon name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.accentText : c.textMuted} />
      <Text numberOfLines={1} style={{ fontWeight: "800", fontSize: stack ? 15 : 13, lineHeight: stack ? 20 : 16, color: on ? c.accentText : c.text }}>{text}</Text>
    </Pressable>
  );
  // 勾了「非安麗會員」時「安麗新朋友」隱藏（中央會自動存成 false）。
  const showNc = !!newcomer && !amway?.nonAmway;
  const nonAmwayBox = (
    <View style={stack ? { gap: space.sm } : { gap: 0, alignSelf: "center" }}>
      {showNc ? checkBox(ID_LABEL.newcomer, !!newcomer?.on, newcomer?.onToggle) : null}
      {checkBox(nonAmwayLabel, !!amway?.nonAmway, amway?.onToggle)}
    </View>
  );
  // 身份（杜杜龍 2026-12-14）：目前是哪一種、是否正在三選一。
  const cur: Identity = amway?.nonAmway ? "non" : newcomer?.on ? "newcomer" : "amway";
  const idLabel = (id: Identity) => (id === "non" ? nonAmwayLabel : ID_LABEL[id]);
  const [choosing, setChoosing] = useState(!!identity?.ask && !readOnly);
  if (identity && choosing && !readOnly) {
    const ids: Identity[] = newcomer ? ["amway", "newcomer", "non"] : ["amway", "non"];
    return (
      <View style={{ gap: space.sm }}>
        <SecTitle text="請先選擇你的身份" />
        {ids.map((id) => {
          const locked = id === "non" && identity.nonLocked;
          const on = !identity.ask && cur === id;
          return (
            <Pressable
              key={id}
              disabled={locked}
              onPress={() => (identity.onPick(id), setChoosing(false))}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: locked }}
              accessibilityLabel={idLabel(id)}
              style={[styles.idRow, { borderColor: on ? c.accent : c.border, borderWidth: on ? 2 : 1, backgroundColor: on ? c.accentSoft : c.surface, opacity: locked ? 0.45 : 1 }]}
            >
              <Icon name={on ? "checkbox" : "square-outline"} size={26} color={on ? c.accentText : c.textMuted} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "800", color: c.text }}>{idLabel(id)}</Text>
                {/* 身份說明小字已移除（杜杜龍 2026-12-14）；只有灰色不能選時才說明原因。 */}
                {locked ? <AppText variant="caption" tone="muted">代填時不能改成這個身份</AppText> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }
  // 身份列（杜杜龍 2026-12-14 模擬圖）：獨立一整列放在最上面（淡綠底：身份＋「重選身份」），姓名那一列就能用整個寬度。
  const idBar = identity ? (
    <View style={[styles.idBar, { backgroundColor: c.accentSoft }]}>
      <Text style={{ fontSize: 12, lineHeight: 16, color: c.textMuted }}>身份</Text>
      <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontWeight: "800", fontSize: 16, lineHeight: 22, color: c.accentText }}>{idLabel(cur)}</Text>
      <Pressable onPress={() => (Keyboard.dismiss(), setFocusKey(null), setChoosing(true))} hitSlop={6} accessibilityRole="button" accessibilityLabel="重選身份" style={[styles.reselect, { borderColor: c.accent, backgroundColor: c.surface }]}>
        <Icon name="swap-horizontal" size={16} color={c.accentText} />
        <Text style={{ fontWeight: "800", fontSize: 13, lineHeight: 16, color: c.accentText }}>重選身份</Text>
      </Pressable>
    </View>
  ) : null;
  const row = [styles.row, stack ? { flexDirection: "column" as const } : null];
  const col = [styles.col, stack ? styles.colStack : null];
  // 「我怎麼找到這個 App？」（杜杜龍 2026-12-14 模擬圖）：三種身份都放在姓名下面同一個位置（杜杜龍 2026-12-14 拿掉標題旁「必填・單選」）；以前放最下面，手機上常被擋住看不到。
  const referral = newcomer?.referral ? (
    <>
      {/* 標題改成「如何得知本App？」（杜杜龍 2026-12-14 晚），「準備中，敬請期待」膠囊放在同一列右邊、只寫這一句（杜杜龍 2026-12-14）。 */}
      <SecTitle text={identity && cur === "non" ? "如何得知本App？（選填）" : "如何得知本App？"} right={refSoon ? <SoonPill /> : null} />
      <View nativeID="mf-ref" pointerEvents={newcomer.referral.locked ? "none" : "box-none"} style={[{ gap: space.sm }, newcomer.referral.locked ? { opacity: 0.45 } : null]}>
        <ReferralPick r={newcomer.referral} bad={isBad("ref")} badDetail={isBad("refDetail")} onFocusChange={setRefFocus} onSoon={setRefSoon} />
      </View>
      {newcomer.referral.locked ? <AppText variant="caption" tone="muted">{newcomer.referral.locked}</AppText> : null}
    </>
  ) : null;
  return (
    <View style={[{ gap: space.sm }, readOnly ? { opacity: stack ? 0.55 : 0.35 } : null]} accessibilityState={{ disabled: !!readOnly }}>
      {/* 鎖住（淡色、要按「編輯」才能改）：整個表單蓋一層透明擋板，網頁上點、拖、刪除都不會穿過去（杜杜龍 2026-12-14 回報反灰時還能刪職稱）。 */}
      {readOnly ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { zIndex: 100 }]} /> : null}
      {/* 身份列永遠置頂（杜杜龍 2026-12-14）：往下滑也黏在面板最上面；外層白底蓋住底下捲過去的欄位。 */}
      {idBar ? <View style={[{ backgroundColor: c.surface, zIndex: 5, paddingBottom: 2 }, Platform.OS === "web" ? ({ position: "sticky", top: 0 } as unknown as ViewStyle) : null]}>{idBar}</View> : null}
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
          <AppText variant="caption" tone="muted">{identity && cur === "non" ? "真實姓名（選填）" : "真實姓名"}</AppText>
          <TextInput {...NO_AUTOFILL} value={v.legal} onChangeText={(x) => set("legal")(x.slice(0, 50))} placeholder="請填寫真實姓名" placeholderTextColor={c.textMuted} accessibilityLabel="真實姓名" style={[type.headline, styles.nameInput, v.legal ? filledStyle : null]} />
        </View>
        {/* 沒有身份列時（舊用法）：「非安麗會員」勾勾放在姓名同一列右邊；一欄直排（至尊模式頁）時改到姓名下面。 */}
        {identity || stack ? null : nonAmwayBox}
      </View>
      {!identity && stack ? nonAmwayBox : null}
      {email ? <EmailField e={email} bad={isBad("email")} /> : null}
      {referral}
      {nc ? (
        // 安麗新朋友：基本資料（加入年份、系統、中心強制同一列）＋帶我認識安麗的人；獎銜、會後會隱藏；職業/職稱在最下面。
        <>
          {/* 安麗會員消費者隱藏「系統、中心」（杜杜龍 2026-12-14）：已存的值保留、不送出（identity-keys.ts），切回安麗事業經營者會自動帶回。 */}
          <SecTitle text="安麗基本資料" />
          <InCol.Provider value>
            <PickBox label="加入年份" tag={tags.join} bad={isBad("join")} value={jy} options={yearOpts} onChange={setYear} shown={jy ? `${jy}年` : PICK_PH} />
            <SecTitle text="帶我認識安麗的人" />
            <View style={row}>
              <View style={col}>
                <NameBox label="上手白金" bad={isBad("plat")} value={v.plat} disabled={v.plat.trim() === UNK} shownDisabled onChange={setPlat} onFocusChange={focusOn("plat")} corner={unkCheck("plat")} />
              </View>
              <View style={col}>
                <NameBox label="上手鑽石" bad={isBad("diam")} value={v.diam} disabled={v.diam.trim() === UNK} shownDisabled onChange={set("diam")} onFocusChange={focusOn("diam")} corner={unkCheck("diam")} />
              </View>
            </View>
            {sugRow(["plat", "diam"])}
          </InCol.Provider>
          {/* 安麗新朋友也要有職業/職稱（杜杜龍 2026-12-14），和非安麗會員一樣放在最下面「其他資料」。 */}
          {identity ? <SecTitle text="其他資料" /> : null}
          <JobTitleField label={identity ? "職業/職稱（選填）" : "職業/職稱"} value={v.title} onChange={(t) => onChange({ title: t })} onFocusChange={setJtFocus} />
          {sysOther && sysWarn ? (
            <AppText variant="caption" style={{ color: c.warning, fontWeight: "800" }} accessibilityLiveRegion="polite">
              {sysWarn}
            </AppText>
          ) : null}
        </>
      ) : showAmway ? (
        <>
          {identity ? <SecTitle text="安麗資料" /> : null}
          {/* 安麗事業經營者：全部必填，職業/職稱也要填（杜杜龍 2026-12-14）。 */}
          <JobTitleField bad={isBad("title")} label="職業/職稱" value={v.title} onChange={(t) => onChange({ title: t })} onFocusChange={setJtFocus} />
          {/* 一排兩格、左右一樣寬（杜杜龍 2026-12-14 模擬圖）；「無／同上」勾選在欄名那一行右邊。哪一格在打字，建議膠囊列就排在那一排正下方。 */}
          <InCol.Provider value>
            {/* 左欄由上而下：加入年份、系統、中心；右欄：我的獎銜、上手白金、上手鑽石（杜杜龍 2026-12-14）。 */}
            <View style={row}>
              <View style={col}>
                <PickBox label="加入年份" tag={tags.join} bad={isBad("join")} value={jy} options={yearOpts} onChange={setYear} shown={jy ? `${jy}年` : PICK_PH} />
              </View>
              <View style={col}>
                <PickBox label="我的獎銜" tag={tags.rank} bad={isBad("rank")} value={rankNone ? "" : v.rank} options={rankOpts} onChange={set("rank")} disabled={rankNone} shown={rankShown} none={{ on: rankNone, onToggle: () => toggleNone("rank") }} />
              </View>
            </View>
            <View style={row}>
              <View style={col}>
                <PickBox
                  label="系統"
                  tag={tags.system}
                  bad={isBad("system")}
                  value={sysNone ? "" : sysOther ? OTHER : v.system}
                  options={sysOpts}
                  onChange={(k) => (setSysOtherPick(k === OTHER), setSystem(k === OTHER ? "" : k))}
                  disabled={sysNone}
                  shown={sysNone ? "無" : sysOther ? "其他" : v.system || PICK_PH}
                  none={{ on: sysNone, onToggle: () => toggleNone("system") }}
                />
              </View>
              <View style={col}>
                <NameBox label="上手白金" bad={isBad("plat")} value={v.plat} onChange={setPlat} onFocusChange={focusOn("plat")} />
              </View>
            </View>
            {sugRow(["plat"])}
            <View style={row}>
              <View style={col}>
                {sysOther ? (
                  // 系統選「其他」：中心那格（左欄最下）換成自訂系統輸入。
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
                    shown={centerNone ? "無" : !systemHg ? (sysVal ? "無" : "先選系統") : v.center ? centerTitle(v.center) : PICK_PH}
                    // 還沒選系統時「無」也能直接勾（杜杜龍 2026-12-14）；只有選了非寰宇系統（中心自動「無」）才鎖住。
                    none={{ on: !systemHg && sysVal ? true : centerNone, disabled: !systemHg && !!sysVal, onToggle: () => toggleNone("center") }}
                  />
                )}
              </View>
              <View style={col}>
                <NameBox label="上手鑽石" bad={isBad("diam")} value={diamSame ? v.plat.trim() || "無" : v.diam} disabled={diamSame} shownDisabled={diamSame} onChange={set("diam")} onFocusChange={focusOn("diam")} corner={<TermCheck small text="同上" on={diamSame} onToggle={toggleDiamSame} />} />
              </View>
            </View>
            {sugRow(["system", "diam"])}
            {/* 會後會小組白金領導人：獨立一整列，「無／不固定」放在欄名那一行右邊（杜杜龍 2026-12-14 模擬圖）。 */}
            <NameBox
              label={amgLabel}
              bad={isBad("amg")}
              value={amgTerm ? amgTerm : v.amg}
              shownDisabled={!!amgTerm} // 勾「無／不固定」時框裡顯示同樣的字、灰色不能改（杜杜龍 2026-12-10）
              onChange={setAmgText}
              disabled={!!amgTerm}
              placeholder="預設同上手白金"
              onFocusChange={focusOn("amg")}
              corner={
                <View style={{ flexDirection: "row", gap: space.md }}>
                  {AMG_TERMS.map((t) => (
                    <TermCheck small key={t} text={t} on={amgTerm === t} onToggle={() => toggleAmg(t)} />
                  ))}
                </View>
              }
            />
            {sugRow(["amg"])}
          </InCol.Provider>
          {sysOther && sysWarn ? (
            <AppText variant="caption" style={{ color: c.warning, fontWeight: "800" }} accessibilityLiveRegion="polite">
              {sysWarn}
            </AppText>
          ) : null}
        </>
      ) : (
        <>
          {identity ? <SecTitle text="其他資料" /> : null}
          <JobTitleField label={identity ? "職業/職稱（選填）" : "職業/職稱"} value={v.title} onChange={(t) => onChange({ title: t })} onFocusChange={setJtFocus} />
        </>
      )}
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
  tagOnEdge: { position: "absolute", top: -9, left: 7, borderRadius: 999 },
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
  sec: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  secBar: { width: 4, height: 16, borderRadius: 2 },
  slot: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  tile: { width: "100%", overflow: "hidden", height: 62, borderRadius: radius.md, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 3 },
  idRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 64, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  soonNote: { alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, minWidth: 0 },
  idBar: { flexDirection: "row", alignItems: "center", gap: space.sm, borderRadius: radius.md, paddingVertical: 6, paddingLeft: space.md, paddingRight: 6 },
  reselect: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 36, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10 },
  refInput: { flexGrow: 2, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  check: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 40 },
  chips: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, minWidth: 0 },
  jtSugRow: { gap: 8, paddingVertical: 2 },
  sugArrow: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  jtSug: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 36, borderWidth: 1.5, borderRadius: 999, paddingLeft: 8, paddingRight: 12 },
  jtChip: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 999, paddingLeft: 8, paddingRight: 4, paddingVertical: 1, maxWidth: "100%" },
});
