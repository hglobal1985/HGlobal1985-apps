import { Button } from "@/ui/button";
import { useModeProfile } from "@/lib/app-mode";
import { useBorderW } from "@/lib/elder-mode";
import { trackFeature } from "@/lib/feature-track";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { type HostInstance, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { api } from "@/api/client";
import { openAccountCenter } from "@/features/account-link";
import { PushSwitchRow } from "@/features/push-switch";
import { hasUnsaved, runGuarded, setUnsavedGuard } from "@/lib/unsaved-guard";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";
import { elderTextScale } from "@/lib/elder-mode";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { Dropdown } from "@/ui/dropdown";
import { SuggestField, useSuggestions } from "@/features/admin/suggest-input";

type FieldView = { value: string; pending: string | null; status: string };
type View_ = {
  /** 會後會小組白金領導人的欄位名稱（中央 field-definitions 的 label，串接指令 2026-12-08.2）。 */
  amgLabel?: string;
  legalName: string;
  nickname: string;
  email: string;
  googleEmail?: string;
  enabled: boolean;
  hglobal: boolean;
  hglobalSystems: string[];
  /** join_date＝加入日期（"YYYY-MM-DD"；串接指令 2026-12-07.3）：中央舊版沒有這欄時當空白。 */
  fields: Record<"education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond", FieldView> & { after_meeting_group?: FieldView } & { join_date?: FieldView };
  rankOptions: { value: string; label: string }[];
  /** 會員編號（只顯示編號；國家由伺服器背景判斷，杜杜龍 2026-12-03）。 */
  memberNumber?: string;
  /** 中央提供的自訂系統提醒詞與提醒範本（{word} 換成命中的詞）；沒有就不提醒。 */
  hglobalCenterWords?: string[];
  hglobalCenterMessage?: string;
  /** 職稱（中央 job_title，「、」隔開；杜杜龍 2026-12-10 加進面板）。 */
  jobTitle?: string;
};

type Key = "job_title" | "legal_name" | "display_name" | "contact_email" | "member_number" | "education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "join_date";

const FIELD_H = 40;
const OTHER = "__other";
const NONE_TERM = "無";
/** 會後會小組白金領導人的兩個專用勾選（杜杜龍 2026-12-08）：存的就是這兩個字。 */
const AMG_TERMS = ["無", "不固定"] as const;
type UpKey = "upline_platinum" | "upline_diamond" | "after_meeting_group";
/** 欄位要顯示的內容：有等待審核的新值就顯示新值（使用者剛填的），沒有才顯示目前生效的值。 */
const shown = (f: { value: string; pending: string | null }) => f.pending ?? f.value;
const formVals = (d: View_): Record<Key, string> => ({ job_title: d.jobTitle ?? "", member_number: d.memberNumber ?? "", legal_name: d.legalName, display_name: d.nickname, contact_email: d.email || d.googleEmail || "", education_system: shown(d.fields.education_system), education_center: shown(d.fields.education_center), rank: shown(d.fields.rank), upline_platinum: shown(d.fields.upline_platinum), upline_diamond: shown(d.fields.upline_diamond), after_meeting_group: d.fields.after_meeting_group ? shown(d.fields.after_meeting_group) : "", join_date: shown(d.fields.join_date ?? { value: "", pending: null }) });
const norm = (s: string) => s.trim().toLowerCase();

/** 加入日期（type "date"，杜杜龍 2026-12-07）：表單裡存成「年-月-日」，三個都選了才是 YYYY-MM-DD；全空＝""（清空）；只選一部分＝還沒選齊，不能儲存。 */
const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateParts = (v: string): [string, string, string] => {
  const [y = "", m = "", d = ""] = v.split("-");
  return [y, m, d];
};
const joinParts = (y: string, m: string, d: string) => (y || m || d ? `${y}-${m}-${d}` : "");
const datePartial = (v: string) => !!v && !FULL_DATE.test(v);
/** 月份顯示數字加英文縮寫（串接指令三、5）。 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const daysIn = (y: string, m: string) => (m ? new Date(Number(y) || 2000, Number(m), 0).getDate() : 31);

/** 欄位標籤：必填欄位旁有橘色「必填」小標籤（中央視覺規範）；「變更需再重新審核」一律固定顯示在第二行（杜杜龍 2026-11-22）；reserveNote＝同一排其他欄位有第二行時，這欄也留一行空間，下拉框才會對齊。 */
/** 小字版（杜杜龍 2026-12-03）：輸入框、下拉選單的字跟欄位名稱同大（12），每一列的行高、間距也一起縮緊；至尊模式（stack）維持大字寬鬆。 */
const CompactForm = createContext(false);

function Label({ text, tag, note, reserveNote, fit }: { /** 一行顯示、太長自動縮小字體。 */ fit?: boolean; text: string; tag?: string; note?: string; reserveNote?: boolean }) {
  const { c } = useTheme();
  const compact = useContext(CompactForm);
  return (
    <View>
      {/* 標題列固定高度（杜杜龍 2026-12-08：獎銜、中心有「通過」標籤、系統沒有，三欄會上下錯開）：高度足夠放下標籤，有沒有標籤都一樣高。 */}
      <View style={[styles.labelRow, compact ? { minHeight: 20, height: 20 } : { height: 24 }]}>
        <AppText variant="caption" tone="muted" numberOfLines={fit ? 1 : undefined} adjustsFontSizeToFit={fit} minimumFontScale={fit ? 0.6 : undefined} style={{ flexShrink: 1 }}>
          {text}
        </AppText>
        {tag ? (
          <View style={[styles.req, { backgroundColor: c.warningSoft, borderColor: c.warning }]}>
            <Text style={{ color: c.warning, fontSize: 12, fontWeight: "800", lineHeight: compact ? 14 : 16 }}>{tag}</Text>
          </View>
        ) : null}
      </View>
      {note ? (
        <Text numberOfLines={1} style={{ color: c.warning, fontSize: 12, fontWeight: "800", lineHeight: 16 }}>
          {note}
        </Text>
      ) : reserveNote ? (
        <View style={{ height: 16 }} />
      ) : null}
    </View>
  );
}

/** 必填沒填時，整列用 2px 橘框＋淡橘底標示（中央視覺規範）。 */
function Row({ bad, z, fixed, anchor, children }: { bad?: boolean; z?: number; /** 欄位代號：給「跳到沒填的欄位」定位用（nativeID＝pf-代號）。 */ anchor?: string; /** 固定外框（透明框＋同樣的內距）：有沒有橘框，欄位位置都不會位移（三欄對齊用，杜杜龍 2026-11-23）。 */ fixed?: boolean; children: ReactNode }) {
  const { c } = useTheme();
  const bw2 = useBorderW(2);
  const compact = useContext(CompactForm);
  const box = { borderWidth: bw2, borderRadius: radius.md, padding: compact ? 2 : 4 };
  return <View nativeID={anchor ? `pf-${anchor}` : undefined} style={[{ gap: 2, zIndex: z ?? 1 }, fixed && { ...box, borderColor: "transparent" }, bad && { ...box, borderColor: c.warning, backgroundColor: c.warningSoft }]}>{children}</View>;
}

/** 已經填寫、鎖住不能改的欄位（會員中心內嵌的個人資料）：欄位框已經是淡化效果，文字也一樣淡化（杜杜龍 2026-11-26）。 */
const FadedForm = createContext(false);


function Input({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { c } = useTheme();
  const bw = useBorderW(1);
  const faded = useContext(FadedForm);
  const compact = useContext(CompactForm);
  return <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.textMuted} autoCapitalize="none" returnKeyType="done" enterKeyHint="done" blurOnSubmit editable={!faded} style={[styles.input, compact ? { fontSize: 12, minHeight: 32, paddingVertical: 4 } : null, { color: faded ? c.textMuted : c.text, borderColor: c.border, borderWidth: bw, backgroundColor: c.surface }]} />;
}

/** 與中央會員相同的「無」勾選框：只寫一個字「無」，排在輸入框／下拉選單右邊。 */
function NoneBox({ on, onToggle, disabled, text = "無" }: { on: boolean; onToggle: () => void; disabled?: boolean; /** 勾選框旁的字（預設「無」；會後會小組另有「不固定」）。 */ text?: string }) {
  const { c } = useTheme();
  const compact = useContext(CompactForm);
  return (
    <Pressable onPress={onToggle} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }} accessibilityLabel={text} style={[styles.none, compact ? { minHeight: 22 } : null, { opacity: disabled ? 0.45 : 1 }]}>
      <Icon name={on ? "checkbox" : "square-outline"} size={18} color={on ? c.accentText : c.textMuted} />
      <AppText variant="caption" style={{ fontWeight: "700", fontSize: 13 }}>{text}</AppText>
    </Pressable>
  );
}

/** 「前往完整版會員中心」：強制單行、依畫面寬度自動縮小字體（杜杜龍 2026-11-24；網頁不支援 adjustsFontSizeToFit，所以自己用寬度與字數算）。 */
export function AccountCenterLink() {
  const { c } = useTheme();
  const onPress = openAccountCenter;
  const color = c.accentText;
  const text = "前往完整版會員中心";
  const [w, setW] = useState(0);
  const chars = [...text].length;
  // 畫字時會再乘「平板倍數 × 至尊倍數」（lib/global-scale.ts），圖示也一樣：所以先在「放大前」的尺寸上算，剛好塞滿一行。
  const k = UI_SCALE * elderTextScale();
  const size = w ? Math.max(9, Math.min(17, Math.floor(((w - 8) / k - 20) / (chars * 1.06)))) : 17;
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={styles.more} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      <Icon name="open-outline" size={20} color={color} />
      <Text numberOfLines={1} style={{ color, fontSize: size, fontWeight: "700", flexShrink: 1 }}>
        {text}
      </Text>
    </Pressable>
  );
}

/** 一欄堆疊版面（至尊模式頁）：下拉選單與右邊的「無」勾選框並排同一列（杜杜龍 2026-11-24）；三欄版面維持原樣（無在選單下方）。 */
function FieldLine({ stack, children }: { stack: boolean; children: ReactNode }) {
  return stack ? <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>{children}</View> : <>{children}</>;
}

/** 視窗頂端的按鈕：文字一律單行。儲存＝金黃色（中央視覺規範），儲存中顯示轉圈圈與「儲存中」。 */
/**
 * 「資料需完整 才可瀏覽課程」視窗：蓋在首頁上層，內容壓縮在一個畫面內。
 * 欄位規則依中央會員最新版（串接指令 2026-11-13.9）：
 * 暱稱必填；勾選「我是 Amway 會員」後系統、中心、獎銜必填（可勾「無」）；獎銜永遠可選，不再等系統與中心（中央 2026-11-23.1）；
 * 系統是清單選單＋「其他」自訂；中心在所選系統是寰宇時是清單選單＋「其他」，否則是一般輸入框；
 * 必填沒填時標示橘框，不送出。直接用會員本人的身分寫回會員中心（行動大學不保存）。
 */
/**
 * 完善個人資料表單（兩種模式共用同一份，杜杜龍 2026-11-24：欄位改了兩邊自動一起變）。
 * inline＝直接放在頁面裡（至尊模式的模式頁，沒有「關閉」鈕、儲存後不關閉）；預設＝上拉選單。
 */
/** 已儲存的資料是否「全部填完」（與畫面上的必填規則相同）：至尊頁用它決定進頁是編輯狀態還是檢視狀態（杜杜龍 2026-11-25）。 */
function formComplete(d: View_ | null): boolean {
  if (!d) return false;
  const v = formVals(d);
  if (!v.legal_name.trim()) return false;
  if (!d.enabled) return true;
  if (!v.member_number.trim() || !v.upline_platinum.trim() || !v.upline_diamond.trim() || (!!d.fields.after_meeting_group && !v.after_meeting_group.trim()) || !v.education_system.trim() || !v.rank.trim()) return false;
  const sys = v.education_system.trim();
  const hg = sys !== NONE_TERM && d.hglobalSystems.some((t) => norm(t) === norm(sys));
  return !hg || !!v.education_center.trim();
}

/** 正在打字（鍵盤開著）：網頁看有沒有輸入框取得焦點，手機看系統鍵盤事件；切換輸入框的瞬間不閃爍（杜杜龍 2026-12-03）。 */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const set = (v: boolean) => {
      if (t) clearTimeout(t);
      t = setTimeout(() => setTyping(v), v ? 0 : 120);
    };
    if (Platform.OS === "web") {
      const isField = (el: Element | null) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
      const on = () => set(isField(document.activeElement));
      document.addEventListener("focusin", on);
      document.addEventListener("focusout", on);
      on();
      return () => {
        document.removeEventListener("focusin", on);
        document.removeEventListener("focusout", on);
        if (t) clearTimeout(t);
      };
    }
    const a = Keyboard.addListener("keyboardDidShow", () => set(true));
    const b = Keyboard.addListener("keyboardDidHide", () => set(false));
    return () => {
      a.remove();
      b.remove();
      if (t) clearTimeout(t);
    };
  }, []);
  return typing;
}

export function ProfilePrompt({ onClose, initial: first, inline = false, focusMissing = false }: { onClose: () => void; initial?: View_ | null; inline?: boolean; /** 資料載入後，標出沒填的欄位並捲到第一個（至尊模式登入後自動帶到模式頁，杜杜龍 2026-11-24）。 */ focusMissing?: boolean }) {
  /** 一欄由上往下排（至尊模式頁，字放大後三欄橫排會被擠爛）；上拉選單版維持原本的緊湊三欄。 */
  const stack = inline;
  const bwWarn = useBorderW(2);
  const bwIn = useBorderW(1);
  const { c } = useTheme();
  const { height: winH, width: winW } = useWindowDimensions();
  const typing = useTyping() && !inline; // 上拉面板打字時：收起推播列與「關閉／儲存」，把高度讓給表單（杜杜龍 2026-12-03 方案 A）
  const { invalidate, refreshMember } = useSession();
  const [data, setData] = useState<View_ | null>(first ?? null);
  const [error, setError] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<Key, string>>({ job_title: "", member_number: "", legal_name: "", display_name: "", contact_email: "", education_system: "", education_center: "", rank: "", upline_platinum: "", upline_diamond: "", after_meeting_group: "", join_date: "" });
  const [terms, setTerms] = useState<{ education_system: string[]; education_center: string[] }>({ education_system: [], education_center: [] });
  const [sysNotice, setSysNotice] = useState<string | null>(null); // 中央擋下自訂系統時的原文提醒（顯示在自訂系統輸入框下方）
  const [otherPick, setOtherPick] = useState<{ education_system?: boolean; education_center?: boolean }>({});
  const [openKey, setOpenKey] = useState<string | null>(null); // 目前展開的下拉選單：展開中的那一列要蓋在所有列的上面
  // 「我是 Amway 會員」勾選（杜杜龍 2026-12-03）：預設打勾（新會員還沒填過本名、或已經是會員），可手動取消；取消＝非會員，Amway 欄位隱藏且不用填。已經取消並存過的人不會又被預設打勾。
  const [tick, setTick] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showBad, setShowBad] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: Key) => (v: string) => setVals((s) => ({ ...s, [k]: v }));
  const setPlat = (v: string) => setVals((s) => ({ ...s, upline_platinum: v, ...(amgFollow ? { after_meeting_group: v } : {}) }));
  // 會員手動改過（內容和最後一次自動複製的上手白金不一樣）就不再同步（串接指令 2026-12-08.2）。
  const setAmg = (v: string) => (v !== vals.upline_platinum && setAmgFollow(false), set("after_meeting_group")(v));
  const setUp = (k: UpKey) => (k === "upline_platinum" ? setPlat : k === "after_meeting_group" ? setAmg : set(k));

  // 會後會小組白金領導人（杜杜龍 2026-12-08）：預設＝上手白金，打上手白金時即時同步過來；會員自己改過（打字、點選、勾無／不固定）就不再跟著變。
  const [amgFollow, setAmgFollow] = useState(true);
  const apply = useCallback((d: View_) => {
    setData(d);
    const v = formVals(d);
    const follow = !v.after_meeting_group.trim(); // 從來沒存過值才自動帶入上手白金（串接指令 2026-12-08.2）
    setAmgFollow(follow);
    setVals(follow && d.fields.after_meeting_group ? { ...v, after_meeting_group: v.upline_platinum } : v);
    setOtherPick({});
    setTick(d.enabled || !d.legalName.trim());
    setError(null);
  }, []);
  const load = useCallback(() => {
    api<View_>("GET", "/me/central-profile")
      .then(apply)
      .catch((e: Error) => setError(e.message));
  }, [apply]);
  useEffect(() => {
    // 開啟時如果首頁已經把資料帶來了，就直接用（不用再等一次網路）；否則才向伺服器要。
    if (first) apply(first);
    else load();
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  // 系統、中心的清單（中央的關聯詞庫，空字串＝整份清單）。
  useEffect(() => {
    if (!tick) return;
    for (const pool of ["education_system", "education_center"] as const)
      api<string[]>("GET", `/me/vocab?pool=${pool}&q=`)
        .then((s) => setTerms((t) => ({ ...t, [pool]: s })))
        .catch(() => undefined);
  }, [tick]);

  const amway = tick;
  // 上手白金／上手鑽石／會後會小組（杜杜龍 2026-11-23、2026-12-08）：自由輸入＋中央建議清單。游標一點進去就打開清單（還沒打字也有）：
  // 中央先列出已註冊、獎銜已審核的會員名字（上手白金與會後會小組＝白金以上、上手鑽石＝鑽石以上），再接關聯詞；名單不自己組、不保存（串接指令 2026-12-08.1）。
  const [uplineFocus, setUplineFocus] = useState<UpKey | null>(null);
  // 職稱（杜杜龍 2026-12-10）：中央 job_title 詞庫的關聯詞；可以填好幾個（「、」或逗號隔開），關聯詞照最後一個在打的字找，點選就換掉最後一個。
  // 2026-12-10 再改：一個框裡放多個職稱標籤（每個有 ✕ 可移除），後面接著打字；打到逗號、頓號、空白或按完成就變成一個標籤，也可以點關聯詞新增。
  // vals.job_title＝標籤＋還在打的字，用「、」接起來（沒按完成也會一起存）。
  const [jtFocus, setJtFocus] = useState(false);
  const [jtDraft, setJtDraft] = useState("");
  useEffect(() => setJtDraft(""), [data]);
  const jtAll = vals.job_title.split(/[,，、]/).map((t) => t.trim()).filter(Boolean);
  const jtChips = jtDraft.trim() && jtAll[jtAll.length - 1] === jtDraft.trim() ? jtAll.slice(0, -1) : jtAll;
  const setJt = (chips: string[], draft: string) => {
    const list = [...new Set(chips.map((t) => t.trim().slice(0, 50)).filter(Boolean))].slice(0, 10);
    setJtDraft(draft);
    set("job_title")([...list, ...(draft.trim() && !list.includes(draft.trim()) ? [draft.trim()] : [])].join("、"));
  };
  const typeJt = (t: string) => {
    const parts = t.split(/[,，、;；\s]+/);
    const rest = parts.pop() ?? "";
    setJt([...jtChips, ...parts], rest.slice(0, 50));
  };
  const jtSug = useSuggestions(jtDraft, "job_title", jtFocus, true).filter((x) => !jtChips.includes(x));
  const pickJt = (x: string) => setJt([...jtChips, x], "");
  const [nameRowW, setNameRowW] = useState(0);
  // 建議清單照中央（串接指令 2026-12-09.8）：伺服器依 field-definitions 的 suggest 決定詞庫（會後會小組＝上手白金的詞庫）；
  // 「較低欄位也建議較高詞庫的名字、同名只放最高一邊」由中央處理，App 不再自己合併上手鑽石的詞庫、不去重。
  const platSug = useSuggestions(vals.upline_platinum, "upline_platinum", amway && uplineFocus === "upline_platinum", true);
  const diamSug = useSuggestions(vals.upline_diamond, "upline_diamond", amway && uplineFocus === "upline_diamond", true);
  const amgSug = useSuggestions(vals.after_meeting_group, "after_meeting_group", amway && uplineFocus === "after_meeting_group", true).filter((x) => !(AMG_TERMS as readonly string[]).includes(x.trim()));
  // 建議清單（杜杜龍 2026-12-03）：直接排在欄位正下方、跟著表單一起捲動（不再用浮在最上層、量位置的選單：鍵盤收起或面板移動時位置會亂跑、還會擋住按鈕）。
  const upList = uplineFocus === "upline_platinum" ? platSug : uplineFocus === "upline_diamond" ? diamSug : uplineFocus === "after_meeting_group" ? amgSug : [];
  const UP_LABEL: Record<UpKey, string> = { upline_platinum: "上手白金", upline_diamond: "上手鑽石", after_meeting_group: data?.amgLabel ?? "會後會小組白金領導人" }; // 名稱一律用中央回的 label
  const amgTerm = (AMG_TERMS as readonly string[]).includes(vals.after_meeting_group.trim()) ? vals.after_meeting_group.trim() : null;
  // Email 還空著時自動帶入 Google 登入信箱（杜杜龍 2026-11-23）：「原本的值」仍是空的，所以按儲存會一併寫回會員中心。
  const initial = data ? { ...formVals(data), contact_email: data.email } : null;
  const changed = initial ? (Object.keys(vals) as Key[]).filter((k) => (amway || k === "legal_name" || k === "display_name" || k === "job_title") && vals[k].trim() !== initial[k].trim()) : [];
  // 尚未儲存的離開攔截（杜杜龍 2026-11-24，只有至尊模式頁的表單）：有改動還沒儲存時，離開畫面前把畫面捲到儲存鈕、顯示「尚未儲存」與「放棄」。
  const amwayChanged = !!data && tick !== data.enabled; // 勾選狀態跟已儲存的不同（要打勾或取消，按儲存才生效）
  const dirty = inline && (changed.length > 0 || amwayChanged);
  // 檢視／編輯狀態（杜杜龍 2026-11-25，只有至尊頁）：資料沒填完＝每次進頁都是編輯狀態，離開前一定先問「資料未完成是否放棄？」；
  // 資料全部填完並儲存之後，再進頁是檢視狀態（欄位不能點），要按「編輯」才能改。
  const savedComplete = formComplete(data);
  const [editing, setEditing] = useState<boolean | null>(null);
  useEffect(() => {
    if (inline && editing === null && data) setEditing(!formComplete(data));
  }, [inline, editing, data]);
  const justSaved = useRef(false);
  useEffect(() => {
    if (justSaved.current && savedComplete) {
      justSaved.current = false;
      setEditing(false);
    }
  }, [savedComplete, data]);
  const readOnly = inline && editing === false;
  const incomplete = inline && editing === true && !savedComplete;
  const guarded = inline && editing === true && (dirty || !savedComplete);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const saveBox = useRef<HostInstance>(null);
  useEffect(() => {
    if (!guarded) {
      setUnsavedGuard(null);
      setLeaving(null);
      return;
    }
    setUnsavedGuard((proceed) => {
      setLeaving(() => proceed);
      setTimeout(() => (saveBox.current as unknown as { scrollIntoView?: (o: object) => void } | null)?.scrollIntoView?.({ block: "center", behavior: "smooth" }), 50);
      return false;
    });
    return () => setUnsavedGuard(null);
  }, [guarded]);
  // 瀏覽器／手機的返回鍵也要攔（杜杜龍 2026-11-24）：有未儲存的改動時先在歷史紀錄多塞一筆「同網址」的記號，
  // 按返回只是退掉這筆記號（畫面不動）；這時再塞回去、顯示「尚未儲存」；按「放棄」才真的退兩步離開。改動儲存或放棄後把記號收掉。
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !guarded) return;
    window.history.pushState({ unsavedMark: true }, "", window.location.href);
    let leaving = false;
    const onPop = () => {
      if (leaving || !hasUnsaved()) return;
      window.history.pushState({ unsavedMark: true }, "", window.location.href);
      runGuarded(() => {
        leaving = true;
        window.history.go(-2);
      });
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!leaving && (window.history.state as { unsavedMark?: boolean } | null)?.unsavedMark) window.history.back();
    };
  }, [guarded]);
  const rankNone = vals.rank === "none";
  const rankLabel = (v: string) => data?.rankOptions.find((o) => o.value === v)?.label ?? v;
  /** 選的系統是不是寰宇：只有寰宇才能選「中心」（杜杜龍 2026-11-22）；其他系統、「無」、還沒選，中心都不能選。 */
  const sysVal = vals.education_system.trim();
  const systemHg = !!data && !!sysVal && sysVal !== NONE_TERM && data.hglobalSystems.some((t) => norm(t) === norm(sysVal));
  /** 換系統時中心跟著連動：非寰宇的系統（含「無」）中心自動填「無」（中央規定三欄必填）；回到寰宇就清空讓會員自己選。 */
  const setSystem = (v: string) => (
    setSysNotice(null),
    setVals((st) => {
      const t = v.trim();
      const hg = !!data && !!t && t !== NONE_TERM && data.hglobalSystems.some((h) => norm(h) === norm(t));
      const center = hg ? (st.education_center.trim() === NONE_TERM ? "" : st.education_center) : t ? NONE_TERM : "";
      return { ...st, education_system: v, education_center: center };
    })
  );
  const missing: Key[] = data ? ([!vals.legal_name.trim() && "legal_name", amway && !vals.member_number.trim() && "member_number", amway && !vals.upline_platinum.trim() && "upline_platinum", amway && !vals.upline_diamond.trim() && "upline_diamond", amway && !!data.fields.after_meeting_group && !vals.after_meeting_group.trim() && "after_meeting_group", amway && !vals.education_system.trim() && "education_system", amway && systemHg && !vals.education_center.trim() && "education_center", amway && !vals.rank.trim() && "rank"].filter(Boolean) as Key[]) : [];

  /** 三欄窄版用的短標籤：審核通過→通過、審核中...→審核中。 */
  const shortTag = (t: string | undefined) => (t === "審核通過" ? "通過" : t === "審核中..." ? "審核中" : t);

  /** 標籤：沒填 → 「必填」；填了就隱藏；中心、獎銜（沒被改動時）等待審核 → 「審核中...」、已通過審核 → 「審核通過」（外觀都同必填）。 */
  const tagFor = (key: "education_system" | "education_center" | "rank" | "display_name" | "legal_name", reviewed = false): string | undefined => {
    const v = vals[key];
    // 「必填」標籤依目前的選擇動態顯示（杜杜龍 2026-11-23）：中心只有系統是寰宇才需要填（非寰宇自動「無」、還沒選系統時還不能選），其他情況不顯示。
    if (key === "education_center" && !systemHg) return undefined;
    if (!v.trim()) return undefined; // 不再顯示「必填」膠囊（杜杜龍 2026-11-23）：全部欄位都必填，未填按儲存會擋下並標橘框
    if (reviewed && data && key !== "display_name" && key !== "legal_name") {
      const f = data.fields[key];
      if (initial && v === initial[key]) {
        if (f.pending !== null || f.status === "pending") return "審核中..."; // 一切以中央回傳的 status 為準（2026-11-24.2：獎銜一律審核、寰宇時中心也審核）
        if (f.status === "approved") return "審核通過";
      }
    }
    return undefined;
  };

  /** 已通過審核的中心、獎銜被改動時，提醒「變更需再重新審核」（單純文字，不加外框，顏色同標籤文字）。 */
  const noteFor = (key: "education_center" | "rank"): string | undefined => {
    const v = vals[key];
    if (!data || !initial || !v.trim() || v === initial[key]) return undefined;
    const f = data.fields[key];
    return f.status === "approved" && f.pending === null ? "變更需再重新審核" : undefined;
  };

  // 至尊模式登入後自動帶到模式頁（focusMissing）：表單資料到了就標出沒填的欄位、捲到第一個，只做一次。
  const focused = useRef(false);
  const firstMissing = missing[0];
  useEffect(() => {
    if (!focusMissing || focused.current || !data) return;
    focused.current = true;
    if (!firstMissing) return;
    setShowBad(true);
    setMsg({ ok: false, text: "請先把標示的欄位填好，再按儲存" });
    if (Platform.OS === "web" && typeof document !== "undefined") setTimeout(() => document.getElementById(`pf-${firstMissing}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 400);
  }, [focusMissing, data, firstMissing]);
  // 不填寫也可以直接關閉（杜杜龍 2026-12-03 改：取消「有勾選就關不掉」；沒填完下次進來仍會自動彈出提醒）。
  const tryClose = onClose;
  const save = async () => {
    if (amway && datePartial(vals.join_date)) {
      setShowBad(true);
      setMsg({ ok: false, text: "加入日期的年、月、日要選齊（不想填就三個都不選）" });
      return;
    }
    if (amway && FULL_DATE.test(vals.join_date) && vals.join_date > new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)) {
      setShowBad(true);
      setMsg({ ok: false, text: "加入日期不能是未來的日期" });
      return;
    }
    if (missing.length) {
      setShowBad(true);
      setMsg({ ok: false, text: "還有標示「必填」的欄位沒填" });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      // 所有改過的欄位一次送出（伺服器同時寫給會員中心），並把最新狀態一起帶回來。
      const r = await api<{ ok: boolean; errors: string[]; pending: boolean; form: View_ | null; systemNotice?: string | null }>("PUT", "/me/central-profile", { changes: changed.map((key) => ({ key, value: vals[key] })), ...(amwayChanged ? { setAmway: tick } : {}) });
      setSysNotice(r.systemNotice ?? null);
      if (r.form) apply(r.form);
      else load();
      if (!r.errors.length && !r.systemNotice) justSaved.current = true; // 儲存成功且資料都填完 → 回到檢視狀態
      if (!r.errors.length && !r.systemNotice) trackFeature("profile_edit");
      setShowBad(false);
      setMsg(r.systemNotice && !r.errors.length ? { ok: false, text: "「系統」需要修改，請看下方紅字提醒" } : r.errors.length ? { ok: false, text: r.errors[0] } : { ok: true, text: r.pending ? "已儲存，部分欄位等待審核" : "已儲存到會員中心" });
      invalidate();
      // 儲存成功後立刻重新取一次會員資料（杜杜龍 2026-11-23 回報本名按儲存後再進來又變空白）：
      // 首頁／設定頁保存的是開啟 App 時帶來的舊資料（含 profileForm、profileMissing），不更新的話再開面板會看到舊值，還會再次誤判「資料不全」而彈出。
      if (!r.errors.length && !r.systemNotice) await refreshMember(0).catch(() => undefined);
      if (!r.errors.length && !r.systemNotice && !inline) onClose(); // 儲存成功就自動關閉視窗（杜杜龍 2026-11-19）；放在頁面裡的不關閉
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  // 系統選「其他」時中心欄被隱藏，它的「變更需再重新審核」也不算（不然其他欄會多留一行空白）。
  const sysNone = vals.education_system.trim() === NONE_TERM;
  // 自訂系統含寰宇旗下中心名稱時提醒改選寰宇（串接指令 2026-11-24.3 第 39 項）：詞清單與提醒範本一律讀中央（field-definitions），讀不到就不提醒、不退回寫死的詞；儲存時以中央的 422 為準（sysNotice）。
  const lowSys = vals.education_system.toLowerCase();
  const sysWord = data?.hglobalCenterMessage ? (data.hglobalCenterWords ?? []).find((w) => w && lowSys.includes(w.toLowerCase())) : undefined;
  const sysWords = sysNotice ?? (sysWord ? (data?.hglobalCenterMessage ?? "").replace("{word}", sysWord) : null);
  const sysIsOther = !sysNone && (otherPick.education_system ?? (!!sysVal && !terms.education_system.includes(vals.education_system)));
  const anyNote = !!((!sysIsOther && noteFor("education_center")) || noteFor("rank"));
  /** 三欄的外框：寬度剛好符合內容（杜杜龍 2026-11-22）；展開中的那一欄要蓋在其他欄與所有列上面。 */
  const colBox = (key: string, children: ReactNode) => (
    <View key={key} style={stack ? { width: "100%", zIndex: openKey === key ? 100 : 1 } : { flex: 1, flexBasis: 0, minWidth: 0, zIndex: openKey === key ? 100 : 1 }}>
      {children}
    </View>
  );
  /** 系統／中心：清單選單＋「其他」自訂輸入＋下方的「無」勾選框（三欄緊湊表單的一欄）。 */
  const listedCol = (key: "education_system" | "education_center", label: string, pop: "left" | "center" | "right") => {
    const v = vals[key];
    const none = v.trim() === NONE_TERM;
    const isCenter = key === "education_center";
    const blocked = isCenter && !systemHg; // 中心只有系統是寰宇才能選
    const list = terms[key];
    const other = !blocked && !none && (otherPick[key] ?? (!!v.trim() && !list.includes(v)));
    const sel = none ? "" : other ? OTHER : v;
    const options = [{ value: "", label: "（未選擇）" }, ...list.map((t) => ({ value: t, label: t })), { value: OTHER, label: "其他" }];
    const onPick = (p: string) => {
      const val = p === OTHER ? "" : p;
      setOtherPick((st) => ({ ...st, [key]: p === OTHER }));
      if (isCenter) set(key)(val);
      else setSystem(val);
    };
    const toggleNone = () => {
      setOtherPick((st) => ({ ...st, [key]: false }));
      if (isCenter) set(key)(none ? "" : NONE_TERM);
      else setSystem(none ? "" : NONE_TERM);
    };
    return {
      other,
      node: colBox(
        key,
        <Row fixed z={openKey === key ? 100 : 1} anchor={key} bad={showBad && missing.includes(key)}>
          <Label text={label} tag={shortTag(tagFor(key, isCenter))} note={isCenter ? noteFor("education_center") : undefined} reserveNote={anyNote} />
          <FieldLine stack={stack}>
          <Dropdown
                            compact={!stack}
            pop={stack ? undefined : pop}
            keepWidth={blocked || none}
            options={options}
            value={sel}
            label={blocked ? (sysVal && sysVal !== "" ? "無" : "先選系統") : none ? "無" : other ? "其他" : v || "（未選擇）"}
            disabled={blocked || none || readOnly}
            open={openKey === key}
            onOpenChange={(o) => setOpenKey(o ? key : null)}
            onPick={onPick}
          />
          <NoneBox on={blocked ? !!sysVal : none} disabled={blocked} onToggle={toggleNone} />
          </FieldLine>
        </Row>,
      ),
    };
  };
  // 加入日期（串接指令 2026-12-07.3，type "date"）：年、月、日三個分開的下拉；三個都選齊才能儲存，全空＝清空；不審核、預設不公開。
  const [jy, jm, jd] = dateParts(vals.join_date);
  const thisYear = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  // 加入年份（杜杜龍 2026-12-10：只留「年」，月日刪除）：中央 join_date 仍是 YYYY-MM-DD，選了年份就沿用原本的月日，
  // 原本沒有月日就存 1 月 1 日；今年的話不能超過今天（中央不收未來日期）。
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const setYear = (y: string) => {
    if (!y) return set("join_date")("");
    let v = `${y}-${jm || "01"}-${jm && jd && Number(jd) <= daysIn(y, jm) ? jd : "01"}`;
    if (v > today) v = y === today.slice(0, 4) ? today : `${y}-01-01`;
    set("join_date")(v);
  };
  const jdOpen = openKey?.startsWith("jd_") ? openKey : null;
  const datePick = (part: "y", pop: "left" | "center" | "right") => {
    const cur = part === "y" ? jy : part === "m" ? jm : jd;
    const options =
      part === "y"
        ? Array.from({ length: thisYear - 1900 + 1 }, (_, i) => String(thisYear - i)).map((v) => ({ value: v, label: `${v}年` }))
        : part === "m"
          ? MONTHS.map((mon, i) => ({ value: String(i + 1).padStart(2, "0"), label: `${i + 1} ${mon}` }))
          : Array.from({ length: daysIn(jy, jm) }, (_, i) => String(i + 1).padStart(2, "0")).map((v) => ({ value: v, label: `${Number(v)}日` }));
    const label = cur ? (part === "y" ? `${cur}年` : part === "m" ? `${Number(cur)} ${MONTHS[Number(cur) - 1] ?? ""}` : `${Number(cur)}日`) : part === "y" ? "年" : part === "m" ? "月" : "日";
    return (
      <View key={part} style={{ flex: 1, minWidth: 0, zIndex: openKey === `jd_${part}` ? 100 : 1 }}>
        <Dropdown
          compact={!stack}
          pop={pop}
          options={[{ value: "", label: "（未選擇）" }, ...options]}
          value={cur}
          label={label}
          disabled={readOnly}
          open={openKey === `jd_${part}`}
          onOpenChange={(o) => setOpenKey(o ? `jd_${part}` : null)}
          onPick={(v) => setYear(v)}
        />
      </View>
    );
  };
  const joinDateRow = (
    <Row fixed z={jdOpen ? 100 : 1} anchor="join_date" bad={showBad && (datePartial(vals.join_date) || (FULL_DATE.test(vals.join_date) && vals.join_date > new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)))}>
      <Label text="加入年份" />
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>{datePick("y", "right")}</View>
    </Row>
  );
  const sysCol = listedCol("education_system", "系統", "center");
  const cenCol = listedCol("education_center", "中心", "right");

  return (
    // 上拉選單（杜杜龍 2026-11-18：取消置中彈窗）：統一用 BottomSheet，可下滑收起；欄位可捲動，儲存／關閉固定在最下面一列。
    <Wrap inline={inline} onClose={tryClose} lift={!!openKey || !!uplineFocus || jtFocus}>
      <Body inline={inline} lift={!!openKey || !!uplineFocus || jtFocus} maxH={Math.round(winH * (winH >= winW ? 0.86 : 0.5))}>
          {stack || typing ? null : <AccountCenterLink />}
          {msg ? (
            <AppText variant="caption" tone={msg.ok ? "success" : "danger"} numberOfLines={2}>
              {msg.text}
            </AppText>
          ) : null}
          {error ? (
            <AppText variant="caption" tone="danger" numberOfLines={2}>
              {error}
            </AppText>
          ) : null}
          {!data && !error ? <AppText tone="muted">讀取中…</AppText> : null}
          {data ? (
            <FadedForm.Provider value={readOnly}>
            <CompactForm.Provider value={!stack}>
            <View pointerEvents={readOnly ? "none" : "auto"} style={[{ gap: space.xs }, readOnly ? { opacity: 0.8 } : null]} accessibilityState={{ disabled: readOnly }}>
              {/* 手機推播（杜杜龍 2026-12-03：移到最上面一整列，不屬於 Amway 欄位，勾了「非 Amway 會員」也照常顯示）。 */}
              {stack || typing ? null : <PushSwitchRow banner compact />}
              {/* 真實姓名（左）＋會員編號（右）同一列；勾了「非 Amway 會員」只剩真實姓名（杜杜龍 2026-12-03）。 */}
              <View style={[styles.amwayCard, { zIndex: openKey || uplineFocus ? 500 : 5 }, inline ? { padding: 0 } : { backgroundColor: c.surfaceMuted }]}>
                {/* 真實姓名（左，比一半窄 5 個字）＋職稱（右，其餘空間）同一列（杜杜龍 2026-12-10）；職稱不屬於 Amway 欄位，勾了「非 Amway 會員」也照常顯示。 */}
                <View onLayout={(e) => setNameRowW(Math.floor(e.nativeEvent.layout.width))} style={stack ? { gap: space.sm } : { flexDirection: "row", gap: 8, alignItems: "flex-start", zIndex: 3 }}>
                  <View style={stack ? { width: "100%" } : nameRowW ? { width: Math.max(90, Math.floor((nameRowW - 8) / 2) - 5 * 12) } : { flex: 1, minWidth: 0 }}>
                    <Row fixed anchor={"legal_name"} bad={showBad && missing.includes("legal_name")}>
                      <Label text="真實姓名" fit />
                      <Input value={vals.legal_name} onChange={set("legal_name")} />
                    </Row>
                  </View>
                  <View style={stack ? { width: "100%" } : { flex: 1, minWidth: 0 }}>
                    <Row fixed anchor="job_title">
                      <Label text="職稱" />
                      <View style={[styles.input, { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, paddingHorizontal: 6, borderColor: jtFocus ? c.accentText : c.border, borderWidth: bwIn, backgroundColor: c.surface }, stack ? { paddingVertical: 6 } : { minHeight: 32, paddingVertical: 3 }]}>
                        {jtChips.map((t) => (
                          <View key={t} style={[styles.jtChip, { backgroundColor: c.accentSoft }]}>
                            <AppText numberOfLines={1} style={{ fontSize: stack ? 15 : 12, lineHeight: stack ? 20 : 16, color: c.accentText, fontWeight: "700", flexShrink: 1 }}>{t}</AppText>
                            {readOnly ? null : (
                              <Pressable onPress={() => setJt(jtChips.filter((x) => x !== t), jtDraft)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`移除職稱 ${t}`}>
                                <Icon name="close" size={stack ? 18 : 14} color={c.accentText} />
                              </Pressable>
                            )}
                          </View>
                        ))}
                        <TextInput
                          value={jtDraft}
                          onChangeText={typeJt}
                          onFocus={() => setJtFocus(true)}
                          onBlur={() => setTimeout(() => setJtFocus(false), 250)}
                          onSubmitEditing={() => setJt([...jtChips, jtDraft], "")}
                          blurOnSubmit={false}
                          editable={!readOnly}
                          placeholder={jtChips.length ? "" : "輸入或點選"}
                          placeholderTextColor={c.textMuted}
                          accessibilityLabel="新增職稱"
                          autoCorrect={false}
                          returnKeyType="done"
                          style={{ flexGrow: 1, flexBasis: 60, minWidth: 60, color: c.text, fontSize: stack ? 16 : 12, paddingVertical: 2, outlineStyle: "none" } as never}
                        />
                      </View>
                    </Row>
                    {jtFocus && jtSug.length ? (
                      <View style={[styles.sugList, { borderWidth: bwWarn, borderColor: c.accentText, backgroundColor: c.surface, marginTop: 2 }]}>
                        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: stack ? 220 : 150 }}>
                          {jtSug.map((x) => (
                            <Pressable key={x} onPress={() => pickJt(x)} accessibilityRole="button" accessibilityLabel={`新增職稱 ${x}`} style={[styles.opt, stack ? null : { minHeight: 30, paddingHorizontal: 10 }]}>
                              <AppText numberOfLines={1} style={stack ? undefined : { fontSize: 12, lineHeight: 16 }}>{x}</AppText>
                            </Pressable>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}
                  </View>
                </View>
                {/* 「非 Amway 會員」勾勾（杜杜龍 2026-12-03；2026-12-10 改靠右對齊，取代「我是 Amway 會員」）：預設不勾＝Amway 欄位直接顯示；勾了＝非會員，只剩真實姓名；隨時可改。取消 Amway 會讓中央把會員編號換回原本固定的那一組。 */}
                <Pressable onPress={() => { setTick((v) => !v); setShowBad(false); setMsg(null); }} disabled={readOnly} accessibilityRole="checkbox" accessibilityState={{ checked: !amway }} style={[styles.none, { minHeight: stack ? FIELD_H : 28, alignSelf: "flex-end" }]}>
                  <Icon name={!amway ? "checkbox" : "square-outline"} size={26} color={!amway ? c.accentText : c.textMuted} />
                  <AppText style={{ fontWeight: "800" }}>非 Amway 會員</AppText>
                </Pressable>
                {amway ? (
                  <>
                    {/* 非 Amway 會員下方第一列：會員編號＋加入年份（杜杜龍 2026-12-10）。 */}
                    <View style={stack ? { gap: 8 } : { flexDirection: "row", gap: 8, alignItems: "flex-start", zIndex: jdOpen ? 100 : 2 }}>
                      <View style={stack ? { width: "100%" } : { flex: 1, minWidth: 0 }}>
                        <Row fixed anchor={"member_number"} bad={showBad && missing.includes("member_number")}>
                          <Label text="會員編號" />
                          <Input value={vals.member_number} onChange={(v) => set("member_number")(v.replace(/[^0-9]/g, "").slice(0, 20))} placeholder="請輸入數字" />
                        </Row>
                      </View>
                      <View style={stack ? { width: "100%" } : { flex: 1, minWidth: 0 }}>{joinDateRow}</View>
                    </View>
                    {/* 上手白金｜上手鑽石並排；下一列會後會小組白金領導人（杜杜龍 2026-12-08：必填，預設同上手白金，可勾「無」「不固定」）。點進欄位就列出會員名字與關聯詞可點選。 */}
                    {([["upline_platinum", "upline_diamond"], ["after_meeting_group"]] as UpKey[][]).map((row) => (
                    <View key={row.join()} style={stack ? { gap: 8 } : { flexDirection: "row", gap: 8, alignItems: "flex-start", zIndex: 1 }}>
                      {row.map((k) => (
                        <View key={k} style={stack ? { width: "100%" } : { flex: 1, minWidth: 0 }}>
                         <Row fixed anchor={k} bad={showBad && missing.includes(k)}>
                          <Label text={UP_LABEL[k]} />
                          {k === "after_meeting_group" ? (
                            // 會後會小組白金領導人：輸入框＋「無」「不固定」兩個專用勾選（勾了就存那兩個字；取消勾選＝回到跟著上手白金）。
                            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                              {/* 勾了「無」或「不固定」＝輸入框鎖住（杜杜龍 2026-12-10）：點不進去、變淡；兩個勾只能擇一（存的值就是那兩個字之一）。 */}
                              <View pointerEvents={amgTerm ? "none" : "auto"} style={{ flex: 1, minWidth: 0, opacity: amgTerm ? 0.45 : 1 }}>
                                <SuggestField value={amgTerm ? "" : vals[k]} editable={!amgTerm && !readOnly} onChange={setUp(k)} onFocusChange={(f) => setUplineFocus((cur) => (f ? k : cur === k ? null : cur))} accessibilityLabel={UP_LABEL[k]} placeholder={amgTerm ? "" : "預設同上手白金"} inputStyle={[stack ? null : { fontSize: 12, minHeight: 32, paddingVertical: 4 }, readOnly || amgTerm ? { color: c.textMuted } : null]} />
                              </View>
                              {AMG_TERMS.map((t) => (
                                <NoneBox key={t} text={t} on={amgTerm === t} disabled={readOnly} onToggle={() => {
                                  setUplineFocus(null);
                                  // 正在打字時勾選：先讓輸入框失去焦點、收鍵盤，不然游標和外框還在，看起來像沒鎖住。
                                  TextInput.State.currentlyFocusedInput?.()?.blur();
                                  Keyboard.dismiss();
                                  if (amgTerm === t) {
                                    setAmgFollow(true);
                                    set(k)(vals.upline_platinum);
                                  } else setAmg(t);
                                }} />
                              ))}
                            </View>
                          ) : (
                            <SuggestField value={vals[k]} onChange={setUp(k)} onFocusChange={(f) => setUplineFocus((cur) => (f ? k : cur === k ? null : cur))} accessibilityLabel={UP_LABEL[k]} inputStyle={[stack ? null : { fontSize: 12, minHeight: 32, paddingVertical: 4 }, readOnly ? { color: c.textMuted } : null]} />
                          )}
                         </Row>
                         {uplineFocus === k && upList.length ? (
                          <View style={[styles.sugList, { borderWidth: bwWarn, borderColor: c.accentText, backgroundColor: c.surface, marginTop: 2 }]}>
                            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: stack ? 220 : 150 }}>
                              {upList.map((x) => (
                                <Pressable key={x} onPress={() => (setUp(k)(x), setUplineFocus(null))} accessibilityRole="button" accessibilityLabel={`選用 ${x}`} style={[styles.opt, stack ? null : { minHeight: 30, paddingHorizontal: 10 }]}>
                                  <AppText numberOfLines={1} style={stack ? undefined : { fontSize: 12, lineHeight: 16 }}>{x}</AppText>
                                </Pressable>
                              ))}
                            </ScrollView>
                          </View>
                         ) : null}
                        </View>
                      ))}
                    </View>
                    ))}
                    {/* 順序：獎銜 > 系統 > 中心（杜杜龍 2026-11-22）。獎銜一律可選；中心只有系統是寰宇才能選。 */}
                    <View style={stack ? { gap: 8 } : { flexDirection: "row", gap: 8, zIndex: 30, alignItems: "flex-start" }}>
                      {colBox(
                        "rank",
                        <Row fixed z={openKey === "rank" ? 100 : 1} anchor={"rank"} bad={showBad && missing.includes("rank")}>
                          <Label text="獎銜" tag={shortTag(tagFor("rank", true))} note={noteFor("rank")} reserveNote={anyNote} />
                          <FieldLine stack={stack}>
                          <Dropdown
                            compact={!stack}
                            pop={stack ? undefined : "left"}
                            keepWidth={rankNone}
                            options={data.rankOptions.filter((o) => o.value !== "none").map((o) => ({ value: o.value, label: o.label }))}
                            value={rankNone ? "" : vals.rank}
                            label={rankNone ? "無" : vals.rank ? rankLabel(vals.rank) : "請選擇"}
                            disabled={rankNone || readOnly}
                            open={openKey === "rank"}
                            onOpenChange={(o) => setOpenKey(o ? "rank" : null)}
                            onPick={set("rank")}
                          />
                          <NoneBox on={rankNone} onToggle={() => set("rank")(rankNone ? "" : "none")} />
                          </FieldLine>
                        </Row>,
                      )}
                      {sysCol.node}
                      {sysCol.other ? (
                        // 系統選「其他」：隱藏中心欄，原位置改成自訂系統的輸入欄（杜杜龍 2026-11-23）。
                        <View style={stack ? { width: "100%" } : { flex: 1, minWidth: 0 }}>
                          <Row fixed anchor={"education_system"} bad={showBad && missing.includes("education_system")}>
                            <Label text="自訂系統" tag={shortTag(tagFor("education_system"))} reserveNote={anyNote} />
                            <Input value={vals.education_system} onChange={setSystem} placeholder="請輸入系統名稱" />
                          </Row>
                        </View>
                      ) : (
                        cenCol.node
                      )}
                    </View>
                    {sysCol.other && sysWords ? (
                      <AppText variant="caption" style={{ color: c.warning, fontWeight: "800" }} accessibilityLiveRegion="polite">
                        {sysWords}
                      </AppText>
                    ) : null}
                    {!sysCol.other && cenCol.other ? <Input value={vals.education_center} onChange={set("education_center")} placeholder="中心：請輸入自訂內容" /> : null}
                  </>
                ) : null}
              </View>
            </View>
            </CompactForm.Provider>
            </FadedForm.Provider>
          ) : null}
      </Body>
      {leaving ? (
        <View accessibilityRole="alert" style={{ borderWidth: bwWarn, borderColor: c.warning, backgroundColor: c.warningSoft, borderRadius: radius.md, padding: space.md, gap: space.sm }}>
          <AppText variant="headline" style={{ color: c.warning }}>
            尚未儲存
          </AppText>
          <AppText>{incomplete ? "會員資料還沒有填完整。要先把資料填完再儲存，還是放棄、直接離開？" : "資料還沒有儲存。請按「儲存」；不想存就按「放棄」，會還原成原本的資料，並留在這一頁。"}</AppText>
        </View>
      ) : null}
      <View ref={saveBox} collapsable={false} style={[styles.actions, typing ? { display: "none" } : null]}>
        {inline ? (
          // 至尊模式頁（杜杜龍 2026-11-25）：檢視狀態＝「編輯｜儲存」同一列（儲存灰掉）；編輯狀態有改動或資料沒填完被攔下時，「放棄」在儲存鈕左邊。
          readOnly ? (
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="編輯" icon="create-outline" onPress={() => setEditing(true)} fullWidth />
            </View>
          ) : dirty || (leaving && incomplete) ? (
            <View style={{ flex: 1 }}>
              <Button
                variant="cancel"
                label="放棄"
                icon="close"
                onPress={() => {
                  const go = leaving;
                  if (data) apply(data);
                  setLeaving(null);
                  setUnsavedGuard(null);
                  if (incomplete && go) go(); // 資料沒填完：放棄＝真的離開；其餘（有改動的完整資料）＝還原並留在這一頁
                  else if (savedComplete) setEditing(false);
                }}
                fullWidth
              />
            </View>
          ) : null
        ) : (
          <View style={{ flex: 1 }}>
            <Button variant="cancel" label="關閉" icon="close" onPress={tryClose} fullWidth />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Button label="儲存" icon="save-outline" onPress={save} disabled={busy || readOnly || (!changed.length && !amwayChanged)} loading={busy} fullWidth />
        </View>
      </View>
    </Wrap>
  );
}

/** 外框：上拉選單，或放在頁面裡的卡片。 */
/** lift＝有下拉選單展開：網頁的每個 View 都是獨立堆疊層，外框也要提到最上層，選單才不會被後面的按鈕、卡片蓋住（杜杜龍 2026-11-24）。 */
function Wrap({ inline, onClose, lift, children }: { inline: boolean; onClose: () => void; lift: boolean; children: ReactNode }) {
  const { c } = useTheme();
  const elderOn = useModeProfile().bigLayout; // 大字版面＝至尊模式：大區塊不畫外框
  return inline ? <View style={[styles.inlineCard, { backgroundColor: c.surface, borderColor: c.border, borderWidth: elderOn ? 0 : 1, zIndex: lift ? 500 : 1 }]}>{children}</View> : <BottomSheet onClose={onClose}>{children}</BottomSheet>;
}

/** 欄位區：上拉選單裡可捲動；放在頁面裡就跟著頁面捲。 */
function Body({ inline, lift, maxH, children }: { inline: boolean; lift: boolean; maxH: number; children: ReactNode }) {
  return inline ? (
    <View style={[styles.sheetBody, { zIndex: lift ? 500 : 1 }]}>{children}</View>
  ) : (
    <ScrollView style={{ maxHeight: maxH }} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheetBody: { gap: space.xs, paddingBottom: space.xs },
  inlineCard: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.md },
  actions: { flexDirection: "row", gap: space.sm, width: "100%" },
  btn: { minHeight: 44, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: space.sm },
  line: { flexDirection: "row", alignItems: "center", gap: space.sm },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 24 },
  req: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1, justifyContent: "center" },
  jtChip: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 999, paddingLeft: 8, paddingRight: 4, paddingVertical: 1, maxWidth: "100%" },
  input: { minHeight: FIELD_H, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16 },
  none: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 28, minWidth: 48 },
  dropdown: { position: "absolute", left: 0, right: 0, borderWidth: 1, borderRadius: radius.md, zIndex: 60, overflow: "hidden" },
  search: { minHeight: 40, borderBottomWidth: 1, paddingHorizontal: space.md, fontSize: 15 },
  sugList: { borderRadius: radius.md, overflow: "hidden" },
  opt: { minHeight: 44, paddingHorizontal: space.md, justifyContent: "center" },
  amwayCard: { borderRadius: radius.md, padding: space.sm, gap: space.xs, zIndex: 5 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44 },
});
