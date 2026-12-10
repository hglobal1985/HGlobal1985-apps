import { Button } from "@/ui/button";
import { useModeProfile } from "@/lib/app-mode";
import { useBorderW } from "@/lib/elder-mode";
import { trackFeature } from "@/lib/feature-track";
import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { type HostInstance, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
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
import { MemberFields, TextBox, type MemberKey, type MemberVals } from "@/features/profile/member-fields";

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
const NONE_TERM = "無";
/** 會後會小組白金領導人的兩個專用勾選（杜杜龍 2026-12-08）：存的就是這兩個字。 */
/** 欄位要顯示的內容：有等待審核的新值就顯示新值（使用者剛填的），沒有才顯示目前生效的值。 */
const shown = (f: { value: string; pending: string | null }) => f.pending ?? f.value;
const formVals = (d: View_): Record<Key, string> => ({ job_title: d.jobTitle ?? "", member_number: d.memberNumber ?? "", legal_name: d.legalName, display_name: d.nickname, contact_email: d.email || d.googleEmail || "", education_system: shown(d.fields.education_system), education_center: shown(d.fields.education_center), rank: shown(d.fields.rank), upline_platinum: shown(d.fields.upline_platinum), upline_diamond: shown(d.fields.upline_diamond), after_meeting_group: d.fields.after_meeting_group ? shown(d.fields.after_meeting_group) : "", join_date: shown(d.fields.join_date ?? { value: "", pending: null }) });
const norm = (s: string) => s.trim().toLowerCase();
/** 共用欄位模組的欄位代號 ↔ 中央欄位代號。 */
const KEY_OF: Record<MemberKey, Key> = { legal: "legal_name", title: "job_title", rank: "rank", system: "education_system", center: "education_center", plat: "upline_platinum", diam: "upline_diamond", amg: "after_meeting_group", join: "join_date" };
const MV_OF: Partial<Record<Key, MemberKey>> = Object.fromEntries(Object.entries(KEY_OF).map(([a, b]) => [b, a]));
const toMV = (r: Record<Key, string>): MemberVals => ({ legal: r.legal_name, title: r.job_title, rank: r.rank, system: r.education_system, center: r.education_center, plat: r.upline_platinum, diam: r.upline_diamond, amg: r.after_meeting_group, join: r.join_date });

/** 加入日期（type "date"，杜杜龍 2026-12-07）：表單裡存成「年-月-日」，三個都選了才是 YYYY-MM-DD；全空＝""（清空）；只選一部分＝還沒選齊，不能儲存。 */
const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const datePartial = (v: string) => !!v && !FULL_DATE.test(v);

/** 欄位標籤：必填欄位旁有橘色「必填」小標籤（中央視覺規範）；「變更需再重新審核」一律固定顯示在第二行（杜杜龍 2026-11-22）；reserveNote＝同一排其他欄位有第二行時，這欄也留一行空間，下拉框才會對齊。 */
/** 小字版（杜杜龍 2026-12-03）：輸入框、下拉選單的字跟欄位名稱同大（12），每一列的行高、間距也一起縮緊；至尊模式（stack）維持大字寬鬆。 */
const CompactForm = createContext(false);

/** 已經填寫、鎖住不能改的欄位（會員中心內嵌的個人資料）：欄位框已經是淡化效果，文字也一樣淡化（杜杜龍 2026-11-26）。 */
const FadedForm = createContext(false);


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
  const { c } = useTheme();
  const { height: winH, width: winW } = useWindowDimensions();
  const typing = useTyping() && !inline; // 上拉面板打字時：收起推播列與「關閉／儲存」，把高度讓給表單（杜杜龍 2026-12-03 方案 A）
  const { invalidate, refreshMember, member } = useSession();
  const [data, setData] = useState<View_ | null>(first ?? null);
  const [error, setError] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<Key, string>>({ job_title: "", member_number: "", legal_name: "", display_name: "", contact_email: "", education_system: "", education_center: "", rank: "", upline_platinum: "", upline_diamond: "", after_meeting_group: "", join_date: "" });
  const [sysNotice, setSysNotice] = useState<string | null>(null); // 中央擋下自訂系統時的原文提醒（顯示在自訂系統輸入框下方）
  // 欄位模組有建議清單浮出來時，外框要提到最上層。
  const [lift, setLift] = useState(false);
  // 每次載入新資料就重建欄位模組（重設它記住的「勾無之前的內容」、會後會是否跟著上手白金）。
  const [ver, setVer] = useState(0);
  // 「我是 Amway 會員」勾選（杜杜龍 2026-12-03）：預設打勾（新會員還沒填過本名、或已經是會員），可手動取消；取消＝非會員，Amway 欄位隱藏且不用填。已經取消並存過的人不會又被預設打勾。
  const [tick, setTick] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showBad, setShowBad] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: Key) => (v: string) => setVals((s) => ({ ...s, [k]: v }));
  const onMV = (patch: Partial<MemberVals>) => {
    if ("system" in patch) setSysNotice(null);
    setVals((st) => {
      const n = { ...st };
      for (const k of Object.keys(patch) as MemberKey[]) n[KEY_OF[k]] = patch[k] ?? "";
      return n;
    });
  };
  const apply = useCallback((d: View_) => {
    setData(d);
    const v = formVals(d);
    const follow = !v.after_meeting_group.trim(); // 從來沒存過值才自動帶入上手白金（串接指令 2026-12-08.2）
    setVals(follow && d.fields.after_meeting_group ? { ...v, after_meeting_group: v.upline_platinum } : v);
    setVer((n) => n + 1);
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
  const amway = tick;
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

  // 自訂系統含寰宇旗下中心名稱時提醒改選寰宇（串接指令 2026-11-24.3 第 39 項）：詞清單與提醒範本一律讀中央（field-definitions），讀不到就不提醒、不退回寫死的詞；儲存時以中央的 422 為準（sysNotice）。
  const lowSys = vals.education_system.toLowerCase();
  const sysWord = data?.hglobalCenterMessage ? (data.hglobalCenterWords ?? []).find((w) => w && lowSys.includes(w.toLowerCase())) : undefined;
  const sysWords = sysNotice ?? (sysWord ? (data?.hglobalCenterMessage ?? "").replace("{word}", sysWord) : null);
  return (
    // 上拉選單（杜杜龍 2026-11-18：取消置中彈窗）：統一用 BottomSheet，可下滑收起；欄位可捲動，儲存／關閉固定在最下面一列。
    <Wrap inline={inline} onClose={tryClose} lift={lift}>
      <Body inline={inline} lift={lift} maxH={Math.round(winH * (winH >= winW ? 0.86 : 0.5))}>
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
              {/* 欄位一律用共用模組 MemberFields（杜杜龍 2026-12-10：和「代填會員資料」面板同一份畫面與規則）。 */}
              <MemberFields
                key={ver}
                vals={toMV(vals)}
                start={initial ? toMV(initial) : toMV(vals)}
                onChange={onMV}
                name={data.nickname}
                avatarUrl={member?.avatarUrl ?? null}
                rankOptions={data.rankOptions}
                hglobalSystems={data.hglobalSystems}
                amgLabel={data.amgLabel ?? "會後會小組白金領導人"}
                showAmway={amway}
                bad={showBad ? (missing.map((k) => MV_OF[k]).filter(Boolean) as MemberKey[]) : []}
                tags={{ rank: noteFor("rank") ?? shortTag(tagFor("rank", true)), center: noteFor("education_center") ?? shortTag(tagFor("education_center", true)) }}
                sysWarn={sysWords}
                readOnly={readOnly}
                stack={stack}
                onLift={setLift}
                extra={
                  // 會員自己才有：會員編號（左）＋「非 Amway 會員」勾勾（右）。勾了＝非會員，Amway 欄位（含編號）隱藏、不用填。
                  <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
                    {amway ? (
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <TextBox label="會員編號" numeric value={vals.member_number} onChange={(v) => set("member_number")(v.replace(/[^0-9]/g, "").slice(0, 20))} placeholder="請輸入數字" bad={showBad && missing.includes("member_number")} />
                      </View>
                    ) : (
                      <View style={{ flex: 1 }} />
                    )}
                    <Pressable onPress={() => { setTick((v) => !v); setShowBad(false); setMsg(null); }} disabled={readOnly} accessibilityRole="checkbox" accessibilityState={{ checked: !amway }} style={[styles.none, { minHeight: 44 }]}>
                      <Icon name={!amway ? "checkbox" : "square-outline"} size={26} color={!amway ? c.accentText : c.textMuted} />
                      <AppText style={{ fontWeight: "800" }}>非 Amway 會員</AppText>
                    </Pressable>
                  </View>
                }
              />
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
