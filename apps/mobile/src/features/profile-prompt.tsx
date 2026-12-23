import { textScale } from "@/lib/text-scale";
import { Button } from "@/ui/button";
import { useModeProfile } from "@/lib/app-mode";
import { useBorderW } from "@/lib/elder-mode";
import { trackFeature } from "@/lib/feature-track";
import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { type HostInstance, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { api } from "@/api/client";
import { storedInviteCode } from "@/lib/invite-link";
import { flashText } from "@/ui/flash-notice";
import { openAccountCenter } from "@/features/account-link";
import { hasUnsaved, runGuarded, setUnsavedGuard } from "@/lib/unsaved-guard";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { sendableKey, type ProfileKey } from "@/features/profile/identity-keys";
import { readDraft, writeDraft } from "@/features/profile/profile-draft";
import { realEmail } from "../../../launch/src/contract/email";
import { MEMBER_KEY_LABEL, MemberEditSheet, MemberFields, memberMissing, type MemberKey, type MemberVals, type MissKey } from "@/features/profile/member-fields";

type FieldView = { value: string; pending: string | null; status: string };
type View_ = {
  /** 夫妻獎銜同步（2026-12-11.3）：有值就在獎銜旁顯示「與配偶同步」。 */
  awardSyncedWith?: string | null;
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
  /** 安麗新朋友、「非安麗會員」文字、如何得知此 App？（串接指令 2026-12-14.1；中央還沒有時沒有這些欄位，畫面照舊）。 */
  nonAmwayLabel?: string;
  newcomer?: { on: boolean; fields: string[]; unknown: string; unknownFields: string[] };
  appReferral?: { value: string; detail: string; options: { value: string; label: string }[]; detailWhen: { option: string; label: string; suggest: string }[] };
};

type Key = ProfileKey; // 欄位代號唯一一份在 identity-keys.ts
/** 安麗新朋友模式會送出的欄位（其他欄位隱藏、已存的值保留，不送）。 */

const FIELD_H = 40;
const NONE_TERM = "無";
/** 會後會小組白金領導人的兩個專用勾選（杜杜龍 2026-12-08）：存的就是這兩個字。 */
/** 欄位要顯示的內容：有等待審核的新值就顯示新值（使用者剛填的），沒有才顯示目前生效的值。 */
const shown = (f: { value: string; pending: string | null }) => f.pending ?? f.value;
/** 系統已經拿到的真 Email（杜杜龍 2026-12-20）：先看已存的聯絡信箱，再看登入帶來的信箱；Apple 代轉信箱不算。 */
const knownEmail = (d: View_ | null): string => (d ? (realEmail(d.email) ? d.email.trim() : realEmail(d.googleEmail) ? (d.googleEmail ?? "").trim() : "") : "");
const formVals = (d: View_): Record<Key, string> => ({ job_title: d.jobTitle ?? "", member_number: d.memberNumber ?? "", legal_name: d.legalName, display_name: d.nickname, contact_email: d.email || d.googleEmail || "", education_system: shown(d.fields.education_system), education_center: shown(d.fields.education_center), rank: shown(d.fields.rank), upline_platinum: shown(d.fields.upline_platinum), upline_diamond: shown(d.fields.upline_diamond), after_meeting_group: d.fields.after_meeting_group ? shown(d.fields.after_meeting_group) : "", join_date: shown(d.fields.join_date ?? { value: "", pending: null }), app_referral: d.appReferral?.value ?? "", app_referral_detail: d.appReferral?.detail ?? "" });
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
  const k = textScale();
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
  return !memberMissing(toMV(formVals(d)), { amway: d.enabled, hglobalSystems: d.hglobalSystems, newcomer: ncOpts(d, d.enabled && !!d.newcomer?.on, d.appReferral?.value ?? ""), refDetail: refDetailOpts(d, d.enabled, d.appReferral?.value ?? "", d.appReferral?.detail ?? ""), email: d.email || d.googleEmail || "" }).length;
}
/** 必填規則的安麗新朋友參數：中央有定義而且勾了才有。 */
function ncOpts(d: View_ | null, on: boolean, referral: string): { unknown: string; referral: string } | null {
  return d?.newcomer && on ? { unknown: d.newcomer.unknown, referral: d.appReferral ? referral : "x" } : null;
}
/** 「如何得知此 App？」必填（杜杜龍 2026-12-14：三種身份都必填）與補充說明必填（選了朋友介紹／Line群組）。 */
function refDetailOpts(d: View_ | null, amway: boolean, referral: string, detail: string): { needed: boolean; detail: string; required: boolean; value: string } {
  const open = refOpen(d, amway);
  return { needed: open && !!d?.appReferral?.detailWhen.some((w) => w.option === referral), detail, required: open, value: referral };
}
/**
 * 這次能不能存「如何得知此 App？」：它是中央的 Amway 欄位，會員中心已經關掉 Amway（非安麗會員）時會擋。
 * 還沒關（安麗會員、新朋友、或這次才選非安麗會員）＝可以（伺服器先存它再關）；已經是非安麗會員＝等中央開放。
 */
function refOpen(d: View_ | null, amway: boolean): boolean {
  return !!d?.appReferral && (amway || d.enabled);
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
  const [vals, setVals] = useState<Record<Key, string>>({ job_title: "", member_number: "", legal_name: "", display_name: "", contact_email: "", education_system: "", education_center: "", rank: "", upline_platinum: "", upline_diamond: "", after_meeting_group: "", join_date: "", app_referral: "", app_referral_detail: "" });
  const [sysNotice, setSysNotice] = useState<string | null>(null); // 中央擋下自訂系統時的原文提醒（顯示在自訂系統輸入框下方）
  // 欄位模組有建議清單浮出來時，外框要提到最上層。
  const [lift, setLift] = useState(false);
  // 每次載入新資料就重建欄位模組（重設它記住的「勾無之前的內容」、會後會是否跟著上手白金）。
  const [ver, setVer] = useState(0);
  // 「我是 Amway 會員」勾選（杜杜龍 2026-12-03）：預設打勾（新會員還沒填過本名、或已經是會員），可手動取消；取消＝非會員，Amway 欄位隱藏且不用填。已經取消並存過的人不會又被預設打勾。
  const [tick, setTick] = useState(true);
  // 「安麗新朋友」勾選（串接指令 2026-12-14.1）：以中央 amway_newcomer 為準；按儲存才寫回。
  const [ncTick, setNcTick] = useState(false);
  // 身份三選一必選（杜杜龍 2026-12-14）：伺服器說這位會員還沒選過（大改版前的舊會員也是）→ 打開先選身份，選了才能儲存；已填過的欄位照常帶入。
  const needIdentity = member?.identityConfirmed === false;
  const [picked, setPicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showBad, setShowBad] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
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
    // 暱稱還空著：帶入 Google 名稱（登入時的名字，杜杜龍 2026-12-12「Google 的名稱要寫入暱稱欄位」）；真實姓名維持空白讓會員自己填。按儲存會一併寫回會員中心。
    const google = (member?.name ?? "").trim();
    if (!v.display_name.trim() && google && google !== d.legalName.trim()) v.display_name = google;
    const follow = !v.after_meeting_group.trim(); // 從來沒存過值才自動帶入上手白金（串接指令 2026-12-08.2）
    setVals(follow && d.fields.after_meeting_group ? { ...v, after_meeting_group: v.upline_platinum } : v);
    setVer((n) => n + 1);
    setTick(d.enabled || !d.legalName.trim());
    setNcTick(!!d.newcomer?.on);
    setError(null);
  }, [member?.name]); // eslint-disable-line react-hooks/exhaustive-deps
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
  // 上次填到一半的內容（profile-draft.ts，杜杜龍 2026-12-23；要排在上面「帶入已存資料」之後，才不會被蓋掉）：第一次拿到資料時接著填；之後只要有改動就記下來，存好或放棄就刪掉。
  const owner = member?.viewAs ? undefined : member?.sub;
  const [drafted, setDrafted] = useState(false);
  useEffect(() => {
    if (!data || drafted) return;
    const d = readDraft(owner);
    if (d) {
      setVals((v) => ({ ...v, ...(d.vals as Partial<Record<Key, string>>) }));
      setTick(d.tick);
      setNcTick(d.nc);
      setPicked(d.picked);
      setSheetEdit(true);
      if (inline) setEditing(true);
      setVer((n) => n + 1);
    }
    setDrafted(true);
  }, [data, drafted, owner, inline]);
  // 邀請連結自動帶入介紹人（杜杜龍 2026-12-15，lib/invite-link.ts、launch core/invite.ts）：
  // 還沒填完基本資料的新會員，這台裝置是用某位會員的邀請連結打開的 → 伺服器記一筆註冊並通知邀請人；
  // 「如何得知本App？」自動選「朋友介紹」、朋友名字＝邀請人的真實本名；系統、中心、上手白金、上手鑽石預先填邀請人的（都可以改）。
  // 存檔時帶 invite:true：畫面沒送到的這四欄（例如身份不是安麗事業經營者時被隱藏的欄位）由伺服器補寫。
  const [invite, setInvite] = useState<{ code: string; name: string } | null>(null);
  const inviteAsked = useRef(false);
  const friendOpt = data?.appReferral?.detailWhen.find((d) => d.suggest === "app_referral_friend")?.option ?? null;
  useEffect(() => {
    if (!data || inviteAsked.current) return;
    inviteAsked.current = true;
    if (formComplete(data)) return;
    const code = storedInviteCode();
    void api<{ referrer: { code: string; name: string; fields: { system: string; center: string; plat: string; diam: string; amg?: string } } | null }>("POST", "/me/invite-start", { code })
      .then((r) => {
        const ref = r.referrer;
        if (!ref) return;
        setInvite({ code: ref.code, name: ref.name });
        setVals((st) => {
          const fill = (cur: string, v: string) => (cur ? cur : v);
          const next = { ...st, education_system: fill(st.education_system, ref.fields.system), education_center: fill(st.education_center, ref.fields.center), upline_platinum: fill(st.upline_platinum, ref.fields.plat), upline_diamond: fill(st.upline_diamond, ref.fields.diam), after_meeting_group: fill(st.after_meeting_group, ref.fields.amg ?? "") };
          return friendOpt && !st.app_referral && !st.app_referral_detail ? { ...next, app_referral: friendOpt, app_referral_detail: ref.name } : next;
        });
      })
      .catch(() => undefined);
  }, [data, friendOpt]);
  const inviteKept = !!invite && vals.app_referral === friendOpt && vals.app_referral_detail.trim() === invite.name;
  const amway = tick;
  const newcomerOn = amway && ncTick && !!data?.newcomer;
  // Email 還空著時自動帶入 Google 登入信箱（杜杜龍 2026-11-23）：「原本的值」仍是空的，所以按儲存會一併寫回會員中心。
  const initial = data ? { ...formVals(data), contact_email: data.email } : null;
  // 切換身份不清掉資料（杜杜龍 2026-12-14 永久）：只送目前身份畫面上有的欄位，被隱藏的一律不送＝會員中心保留原值，切回來自動復原（規則在 identity-keys.ts）。
  const changed = initial ? (Object.keys(vals) as Key[]).filter((k) => sendableKey(k, { amway, newcomer: newcomerOn, refOpen: refOpen(data, amway) }) && vals[k].trim() !== initial[k].trim()) : [];
  // 尚未儲存的離開攔截（杜杜龍 2026-11-24，只有至尊模式頁的表單）：有改動還沒儲存時，離開畫面前把畫面捲到儲存鈕、顯示「尚未儲存」與「放棄」。
  const amwayChanged = !!data && tick !== data.enabled; // 勾選狀態跟已儲存的不同（要打勾或取消，按儲存才生效）
  // 安麗新朋友勾勾有改（勾了「非安麗會員」就不送：中央會自動存成 false）。
  const ncChanged = !!data?.newcomer && amway && ncTick !== data.newcomer.on;
  const touched = changed.length > 0 || amwayChanged || ncChanged;
  const dirty = inline && touched;
  // 停手半秒才寫進手機，打字不會卡；欄位以外只有「選過身份」也算（還沒改任何字也要記得）。
  const draftText = drafted && data && (touched || (picked && (needIdentity || !data.legalName.trim()))) ? JSON.stringify({ vals: Object.fromEntries(changed.map((k) => [k, vals[k]])), tick, nc: ncTick, picked }) : "";
  useEffect(() => {
    if (!drafted) return;
    const t = setTimeout(() => writeDraft(owner, draftText ? (JSON.parse(draftText) as Parameters<typeof writeDraft>[1]) : null), draftText ? 400 : 0);
    return () => clearTimeout(t);
  }, [drafted, draftText, owner]);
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
  // 上拉面板也一樣（杜杜龍 2026-12-12）：資料全部填完、而且沒有等待審核的欄位（獎銜、中心都審核通過）→ 打開時淡色鎖住，按「編輯」才能改；沒填完或審核中照舊直接可改。
  const reviewDone = !!data && (!data.enabled || (["rank", "education_center"] as const).every((k) => { const f = data.fields[k]; return !f || (f.pending === null && f.status !== "pending"); }));
  const [sheetEdit, setSheetEdit] = useState(false);
  const sheetLocked = !inline && !!data && savedComplete && reviewDone && !sheetEdit && !needIdentity; // 還沒選過身份的人一律直接可以選、可以填
  const readOnly = (inline && editing === false) || sheetLocked;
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
  /** 選的系統是不是寰宇：只有寰宇才能選「中心」（杜杜龍 2026-11-22）；其他系統、「無」、還沒選，中心都不能選。 */
  const sysVal = vals.education_system.trim();
  const systemHg = !!data && !!sysVal && sysVal !== NONE_TERM && data.hglobalSystems.some((t) => norm(t) === norm(sysVal));
  // 必填規則一律用模組的 memberMissing（杜杜龍 2026-12-10：除了職稱全部必填；非 Amway 會員只剩真實姓名）。
  const missing: Key[] = data ? memberMissing(toMV(vals), { amway, hglobalSystems: data.hglobalSystems, newcomer: ncOpts(data, newcomerOn, vals.app_referral), refDetail: refDetailOpts(data, amway, vals.app_referral, vals.app_referral_detail), email: vals.contact_email }).map((k) => (k === "ref" ? "app_referral" : k === "refDetail" ? "app_referral_detail" : k === "email" ? "contact_email" : KEY_OF[k])) : [];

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
  // 有改動時面板會先問「放棄修改嗎？」，按了放棄才會走到這裡 → 草稿一起刪掉；什麼都沒改（只選了身份）就留著，下次不用重選。
  const tryClose = () => {
    if (touched) writeDraft(owner, null);
    onClose();
  };
  const save = async () => {
    if (needIdentity && !picked) {
      setMsg({ ok: false, text: "請先選擇你的身份" });
      return;
    }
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
      // 紅字寫出是哪幾個欄位沒填（杜杜龍 2026-12-12）。
      const names = missing.map((k) => (k === "contact_email" ? MEMBER_KEY_LABEL.email : k === "app_referral" ? MEMBER_KEY_LABEL.ref : k === "app_referral_detail" ? MEMBER_KEY_LABEL.refDetail : MV_OF[k] === "amg" ? data?.amgLabel ?? MEMBER_KEY_LABEL.amg : MV_OF[k] ? MEMBER_KEY_LABEL[MV_OF[k]!] : "")).filter(Boolean);
      setMsg({ ok: false, text: `還沒填：${names.join("、")}` });
      // 「如何得知此 App？」在面板最下面，手機上常被擋住看不到（杜杜龍 2026-12-14）：沒填就自動捲到它。
      if (Platform.OS === "web" && typeof document !== "undefined" && missing.some((k) => k === "app_referral" || k === "app_referral_detail")) setTimeout(() => document.getElementById("mf-ref")?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      // 所有改過的欄位一次送出（伺服器同時寫給會員中心），並把最新狀態一起帶回來。
      const r = await api<{ ok: boolean; errors: string[]; pending: boolean; form: View_ | null; systemNotice?: string | null }>("PUT", "/me/central-profile", { changes: changed.map((key) => ({ key, value: vals[key] })), ...(amwayChanged ? { setAmway: tick } : {}), ...(ncChanged ? { setNewcomer: ncTick } : {}), ...(needIdentity ? { identityConfirmed: true } : {}), ...(invite ? { invite: true } : {}) });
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
      if (!r.errors.length && !r.systemNotice) writeDraft(owner, null); // 存好了，草稿刪掉
      if (!r.errors.length && !r.systemNotice && !inline) flashText(r.pending ? "已儲存，部分欄位等待審核" : "已儲存到會員中心");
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
  // 欄位一律用共用模組（杜杜龍 2026-12-10：和「代填會員資料」面板一模一樣）。
  const fieldProps: Parameters<typeof MemberFields>[0] = {
    vals: toMV(vals),
    start: initial ? toMV(initial) : toMV(vals),
    onChange: onMV,
    name: vals.display_name || data?.nickname || "",
    avatarUrl: member?.avatarUrl ?? null,
    rankOptions: data?.rankOptions ?? [],
    hglobalSystems: data?.hglobalSystems ?? [],
    amgLabel: data?.amgLabel ?? "會後會小組白金領導人",
    showAmway: amway,
    bad: showBad ? (missing.map((k) => (k === "contact_email" ? "email" : k === "app_referral" ? "ref" : k === "app_referral_detail" ? "refDetail" : MV_OF[k])).filter(Boolean) as MissKey[]) : [],
    // Email（杜杜龍 2026-12-20）：系統已拿到真 Email＝反灰、按「修改」才能改；沒拿到＝「請輸入 Email」。安麗事業經營者必填。
    email: data ? { value: vals.contact_email, known: knownEmail(data), onChange: (x) => (setVals((o) => ({ ...o, contact_email: x })), setMsg(null)), required: amway && !newcomerOn } : undefined,
    tags: { rank: noteFor("rank") ?? shortTag(tagFor("rank", true)) ?? (data?.awardSyncedWith ? "與配偶同步" : undefined), center: noteFor("education_center") ?? shortTag(tagFor("education_center", true)) },
    sysWarn: sysWords,
    readOnly,
    stack,
    onLift: setLift,
    // 「非 Amway 會員」（姓名列右上角）：勾了＝非會員，Amway 欄位隱藏、不用填。會員編號欄位已移除（杜杜龍 2026-12-10）。
    amway: {
      nonAmway: !amway,
      onToggle: readOnly ? undefined : () => { setTick((v) => !v); setShowBad(false); setMsg(null); },
    },
    nonAmwayLabel: data?.nonAmwayLabel,
    // 身份三選一（杜杜龍 2026-12-14）：還沒存過真實姓名的新會員一打開先選身份；之後用姓名列右邊的「重選身份」改。
    identity: data
      ? {
          ask: !picked && (needIdentity || (!data.legalName.trim() && !data.newcomer?.on)),
          onPick: (id) => { setTick(id !== "non"); setNcTick(id === "newcomer"); setPicked(true); setShowBad(false); setMsg(null); },
        }
      : undefined,
    // 安麗新朋友（串接指令 2026-12-14.1，C 款）：中央有定義才顯示。
    newcomer: data?.newcomer
      ? {
          on: newcomerOn,
          onToggle: readOnly ? undefined : () => { setNcTick((v) => !v); setShowBad(false); setMsg(null); },
          unknown: data.newcomer.unknown,
          referral: data.appReferral
            ? {
                value: vals.app_referral,
                detail: vals.app_referral_detail,
                options: data.appReferral.options,
                detailWhen: data.appReferral.detailWhen,
                onChange: (p) => setVals((st) => ({ ...st, ...(p.referral !== undefined ? { app_referral: p.referral } : {}), ...(p.detail !== undefined ? { app_referral_detail: p.detail } : {}) })),
                locked: refOpen(data, amway) ? undefined : "已經是非安麗會員：會員中心開放後才能填這一題",
                inviteNote: inviteKept && invite ? `由 ${invite.name} 的邀請連結自動帶入` : undefined,
              }
            : undefined,
        }
      : undefined,
  };
  // 上拉面板（新會員自動彈出、「我」頁點名字）：和代填面板同一個 MemberEditSheet，只有欄位、取消、儲存（杜杜龍 2026-12-10 移除訊息通知與完整版會員中心）。
  if (!inline)
    return (
      <MemberEditSheet
        key={ver}
        {...fieldProps}
        selfCouple
        loading={!data || !drafted}
        onClose={tryClose}
        onSave={save}
        onEdit={sheetLocked ? () => setSheetEdit(true) : undefined}
        dirty={touched}
        busy={busy}
        error={error ?? (msg && !msg.ok ? msg.text : null)}
      />
    );
  return (
    // 至尊模式頁（放在頁面裡）：維持原本的外框、檢視／編輯狀態與「尚未儲存」攔截。：統一用 BottomSheet，可下滑收起；欄位可捲動，儲存／關閉固定在最下面一列。
    <Wrap inline={inline} onClose={tryClose} lift={lift}>
      <Body inline={inline} lift={lift} maxH={Math.round(winH * (winH >= winW ? 0.86 : 0.5))}>
          {msg ? (
            <AppText variant="caption" tone={msg.ok ? "success" : "danger"} numberOfLines={4}>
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
            <View style={[{ gap: space.xs }, readOnly ? { opacity: 0.5 } : null]} accessibilityState={{ disabled: readOnly }}>
              {/* 欄位一律用共用模組 MemberFields（杜杜龍 2026-12-10：和「代填會員資料」面板同一份畫面與規則）。 */}
              <MemberFields key={ver} {...fieldProps} />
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
          <AppText>{incomplete ? "會員資料還沒有填完整。要先把資料填完再儲存，還是按「取消」直接離開？" : "資料還沒有儲存。請按「儲存」；不想存就按「取消」，會還原成原本的資料，並留在這一頁。"}</AppText>
        </View>
      ) : null}
      <View ref={saveBox} collapsable={false} style={[styles.actions, typing ? { display: "none" } : null]}>
        {inline ? (
          // 至尊模式頁（杜杜龍 2026-11-25）：檢視狀態＝「編輯｜儲存」同一列（儲存灰掉）；按了編輯，同一顆按鈕變「取消」（還原並回到檢視狀態；資料沒填完被攔下時＝真的離開）。
          readOnly ? (
            <View style={{ flex: 1 }}>
              <Button variant="dangerSolid" label="編輯" icon="create-outline" onPress={() => setEditing(true)} fullWidth />
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <Button
                variant="cancel"
                label="取消"
                icon="close"
                // 按了「編輯」之後，這顆按鈕留在原位、文字變「取消」（杜杜龍 2026-12-12：按鈕不要消失）；資料沒填完又沒東西可還原時灰色不能按。
                disabled={!savedComplete && !dirty && !leaving}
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
          )
        ) : (
          <View style={{ flex: 1 }}>
            <Button variant="cancel" label="下次再填" icon="time-outline" onPress={tryClose} fullWidth />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Button label="儲存" icon="save-outline" onPress={save} disabled={busy || readOnly || (!changed.length && !amwayChanged && !ncChanged)} loading={busy} fullWidth />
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
