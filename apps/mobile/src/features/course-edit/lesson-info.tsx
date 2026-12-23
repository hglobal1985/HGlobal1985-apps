import { shortRank } from "@/features/rank-short";
import { nameKeyOf } from "@/features/sharers/bind-row";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type CourseDetail, type Lesson } from "@/api/client";
import { useRankOptions } from "@/features/admin/person-extra";
import type { SelectOption } from "@/ui";
import { forgetSharerLink, useSharerLink } from "@/features/sharers/linked-title";
import { JobTitleField } from "@/features/profile/member-fields";
import { RotatingPhoto } from "@/features/sharers/rotating-photo";
import { AvatarManageSheet } from "@/features/avatar/avatar-manage";
import { useSession } from "@/state/session";
import { SuggestField, SuggestList, useSuggestions } from "@/features/admin/suggest-input";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, DateSelect, FormBlock, Icon, NoticeBox, Pill, SegmentTabs, Select, SettingsBlocks, todayStr } from "@/ui";
import { ExtrasEditor, type ExtraDraft } from "./lesson-extras";
import { IconButton } from "@/ui/icon-button";
import { Check } from "@/ui/check";
import { effListType, forcedHint, RedHint } from "./list-type";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 【教材基本資料模組】（杜杜龍 2026-12-04：新增、編輯任何教材一律同一種格式，不再有舊的章節格式）
 * 欄位與順序固定：① 主題／總結 ② 分享者｜標題 ③ 獎銜｜職稱 ④ 活動日期＋「同課程」勾選。
 * 用在：影片教材（原章節）、連結教材、上傳的檔案教材、Mux 影片教材，以及區塊內／右下角「＋新增教材」的新增面板。
 * 分欄收起（杜杜龍 2026-12-10，比照編輯課程卡的基本資料）：標題一直顯示；「教材屬性」「上台者」「活動日期」「附件」各一欄，全部預設收起。
 * 要改這組欄位的樣子或規則，只改這個檔案；不可在各面板另畫一套。
 */
export type ExtraSharerInfo = { name: string; rank: string; title: string; /** 這位是主持人（杜杜龍 2026-12-21：每位上台者都可以勾，以後可篩選主持人）。 */ host?: boolean };
/** 一則教材的分享者不設人數上限：第 1 位用 sharer／sharerRank／sharerTitle，其他放 extras。 */
export type LessonInfo = { /** 第 1 位上台者是主持人。 */ sharerHost: boolean; extras: ExtraSharerInfo[]; /** 主講（同一門課只能一堂；杜杜龍 2026-12-09）。 */ isLead: boolean; title: string; sharer: string; sharerRank: string; sharerTitle: string; follow: boolean; eventDate: string; isSpeaker: boolean; isSummary: boolean; /** 只有「新增連結教材」用：完整版影片（網址帶入同區塊其他教材的來源、名稱固定）。 */ isFull: boolean; /** 「完整版影片」標記（杜杜龍 2026-12-13）：新增與編輯都能勾，封面右下角出現小箱子。 */ fullMark: boolean; /** 勾了＝這則教材沒有上台者（收起上台者欄位並清空）。 */ noSharer: boolean; /** 顯示在「附件」（true）或「列表」（false）（杜杜龍 2026-12-19 改成二選一；原「開新視窗下載」）。 */ openNew: boolean; /** 短片（只有影片教材；杜杜龍 2026-12-07）。 */ isShort: boolean; /** 短片是手動設定的（自動規則不改）；改成 false＝儲存後恢復自動判斷。 */ shortManual: boolean; /** 上台者框裡改過的職稱（名字鍵 → 名字、職稱）：存檔時直接寫進這個人的資料（杜杜龍 2026-12-13）。 */ profileTitles: Record<string, { name: string; title: string }>; /** 勾了「同步更新獎銜」的上台者（名字鍵 → 名字）：存檔時把這堂選的獎銜寫進這個人的資料（杜杜龍 2026-12-13）。 */ rankSync: Record<string, string> };

/** 勾了「總結」的教材，名稱固定為這兩個字（伺服器也會強制）。 */
export const SUMMARY_TITLE = "總結";
/** 勾了「完整版影片」的教材，名稱固定為這個。 */
export const FULL_TITLE = "完整版影片";

export function lessonInfoOf(course: CourseDetail, lesson?: Lesson): LessonInfo {
  return {
    sharerHost: !!lesson?.sharerHost,
    extras: (lesson?.extraSharers ?? []).map((x) => ({ name: x.name, rank: x.rank, title: x.title, ...(x.host ? { host: true } : {}) })),
    isLead: !!lesson?.isLead,
    title: lesson?.title ?? "",
    sharer: lesson?.sharer ?? "",
    sharerRank: lesson?.sharerRank ?? "",
    sharerTitle: lesson?.sharerTitle ?? "",
    // 日期預設「同課程」：課程日期改了這個教材跟著變；取消勾選才自己選日期。
    follow: lesson ? !!lesson.dateFollows : true,
    eventDate: (lesson && !lesson.dateFollows ? lesson.eventDate : null) ?? course.eventStart ?? todayStr(),
    isSpeaker: !!lesson?.isSpeaker,
    isSummary: !!lesson?.isSummary,
    isFull: false,
    fullMark: !!lesson?.fullMark,
    noSharer: false,
    openNew: lesson ? !!lesson.openNew : true,
    isShort: !!lesson?.isShort,
    shortManual: !!lesson?.shortManual,
    profileTitles: {},
    rankSync: {},
  };
}

/** 實際要存的名稱（勾總結＝固定「總結」）。 */
export const infoTitle = (v: LessonInfo) => (v.isFull ? FULL_TITLE : v.title.trim() || (v.isSummary ? SUMMARY_TITLE : "")); // 總結的標題可自訂（杜杜龍 2026-12-09），空白才用「總結」
/** 實際要存的日期（同課程＝null）。 */
export const infoDate = (v: LessonInfo) => (v.follow ? null : v.eventDate || null);

/** 上台者框裡改過、而且這則教材還有這位上台者的職稱修改。 */
const profileEdits = (v: LessonInfo) => {
  const names = new Set([v.sharer, ...v.extras.map((x) => x.name)].map((x) => nameKeyOf(x.trim())).filter(Boolean));
  return Object.entries(v.profileTitles).filter(([k, x]) => names.has(k) && x.name.trim()).map(([, x]) => ({ name: x.name.trim(), title: x.title }));
};
/** 勾了同步更新獎銜、這則教材還有這位、而且有選獎銜的上台者：名字＋這堂選的獎銜。 */
const rankSyncs = (v: LessonInfo) => {
  const all = [{ name: v.sharer, rank: v.sharerRank }, ...v.extras];
  return Object.keys(v.rankSync).flatMap((k) => {
    const x = all.find((y) => nameKeyOf(y.name.trim()) === k);
    return x && x.rank ? [{ name: x.name.trim(), rank: x.rank }] : [];
  });
};
/** 兩組職稱合併（「、」接起來、不重複）。 */
const mergeTitleText = (...xs: string[]) => [...new Set(xs.flatMap((x) => x.split(/[,，、]/)).map((t) => t.trim()).filter(Boolean))].join("、");

/** 其他分享者的比對用字串（沒填姓名的整組不算）。 */
const extrasKey = (v: LessonInfo) => JSON.stringify(v.extras.filter((x) => x.name.trim()).map((x) => [x.name.trim(), x.rank, x.title.trim(), !!x.host]));

/** 跟原本的內容比，有沒有改動（沒傳 lesson＝新增中，有填任何東西就算改動）。 */
export function lessonInfoDirty(v: LessonInfo, course: CourseDetail, lesson?: Lesson): boolean {
  const b = lessonInfoOf(course, lesson);
  if (profileEdits(v).length || rankSyncs(v).length) return true;
  if (!lesson) return !!v.title.trim() || !!v.sharer.trim() || !!v.sharerRank || !!v.sharerTitle.trim() || extrasKey(v) !== "[]" || v.isLead || v.isSpeaker || v.isSummary || v.isFull || v.fullMark || !v.follow;
  return v.title !== b.title || v.sharer !== b.sharer || v.sharerRank !== b.sharerRank || v.sharerTitle !== b.sharerTitle || extrasKey(v) !== extrasKey(b) || v.isLead !== b.isLead || v.follow !== b.follow || (!v.follow && v.eventDate !== b.eventDate) || v.isSpeaker !== b.isSpeaker || v.isSummary !== b.isSummary || v.fullMark !== b.fullMark || v.openNew !== b.openNew || v.isShort !== b.isShort || v.shortManual !== b.shortManual;
}

/**
 * 送給 PATCH /admin/lessons/:id 的欄位：編輯時只送有改的；新增時（沒傳 lesson）只送有填的。
 * `skip`：呼叫端已用別的 API 存過的欄位（例如連結教材的名稱與日期由 /material 一起存）。
 */
export function lessonInfoBody(v: LessonInfo, course: CourseDetail, lesson?: Lesson, skip: ("title" | "eventDate")[] = [], withOpenNew = false): Record<string, unknown> {
  const b = lessonInfoOf(course, lesson);
  const out: Record<string, unknown> = {};
  const prof = profileEdits(v);
  if (prof.length) out.sharerProfiles = prof;
  const rs = rankSyncs(v);
  if (rs.length) out.sharerRanks = rs;
  const changed = (k: keyof LessonInfo) => (lesson ? v[k] !== b[k] : !!v[k]);
  if (!skip.includes("title") && (v.isFull ? true : changed("title") || (v.isSummary && !b.isSummary)) && infoTitle(v)) out.title = infoTitle(v);
  if (changed("sharer")) out.sharer = v.sharer.trim();
  if (changed("sharerRank")) out.sharerRank = v.sharerRank;
  if (changed("sharerTitle")) out.sharerTitle = v.sharerTitle.trim();
  if (lesson ? extrasKey(v) !== extrasKey(b) : extrasKey(v) !== "[]") out.extraSharers = v.extras.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), rank: x.rank, title: x.title.trim(), ...(x.host ? { host: true } : {}) }));
  if (lesson ? v.sharerHost !== b.sharerHost : v.sharerHost) out.sharerHost = v.sharerHost;
  if (lesson ? v.isLead !== b.isLead : v.isLead) out.isLead = v.isLead;
  if (!skip.includes("eventDate") && (lesson ? v.follow !== b.follow || (!v.follow && v.eventDate !== b.eventDate) : !v.follow)) out.eventDate = infoDate(v);
  if (lesson ? v.isSpeaker !== b.isSpeaker : v.isSpeaker) out.isSpeaker = v.isSpeaker;
  if (lesson ? v.isSummary !== b.isSummary : v.isSummary) out.isSummary = v.isSummary;
  if (lesson ? v.fullMark !== b.fullMark : v.fullMark || v.isFull) out.fullMark = v.fullMark || v.isFull;
  if (withOpenNew && (lesson ? v.openNew !== b.openNew : true)) out.openNew = v.openNew;
  // 短片：手動勾／取消＝送 true／false（伺服器記成手動）；改回自動判斷＝送 null。
  if (lesson?.isShort !== undefined) {
    if (!v.shortManual && b.shortManual) out.isShort = null;
    else if (v.shortManual && (v.isShort !== b.isShort || !b.shortManual)) out.isShort = v.isShort;
  }
  return out;
}

/** 同一組（影片教材＝整門課；其他教材＝同一個區塊）裡的其他教材：主題、總結各只能有一個，勾新的會取代原本那個。 */
export function peersOf(course: CourseDetail, lesson?: Lesson, block?: string): Lesson[] {
  if (lesson && !lesson.material) return course.lessons.filter((l) => !l.material && !l.section && l.id !== lesson.id);
  return blockPeers(course, lesson, block);
}

/** 同一個區塊（沒有區塊＝最前面未歸區塊的那一組）裡、同種類（影片教材／其他教材）的其他教材。
 * 「主題」用這個：杜杜龍 2026-12-10 改成影片教材也是每個區塊一個（一張卡可能有多個區塊）。 */
export function blockPeers(course: CourseDetail, lesson?: Lesson, block?: string): Lesson[] {
  const chapter = !!lesson && !lesson.material;
  const target = lesson?.id;
  let cur: string | null = null;
  let mine: string | null | undefined = lesson ? undefined : (block ?? null);
  const groups = new Map<string | null, Lesson[]>();
  for (const l of course.lessons) {
    if (l.section) {
      cur = l.id;
      continue;
    }
    if (l.id === target) mine = cur;
    else if (chapter ? l.material : !l.material || l.full) continue;
    else groups.set(cur, [...(groups.get(cur) ?? []), l]);
  }
  return mine === undefined ? [] : (groups.get(mine) ?? []);
}

/** 一位上台者的框框（展開編輯）：頭像＋狀態、姓名（輸入一個字出現關連詞）、獎銜（＋他目前最新的獎銜）、職稱（會員資料同一個模組）。
 * 點選關連詞的姓名＝自動帶入獎銜（`/admin/sharer-profile`，杜杜龍 2026-12-10），帶入後仍可手動改。
 * 2026-12-13 杜杜龍：移除綁定相關功能（綁定會員鈕、選會員自動綁定、出現幾堂）；只顯示「已綁定會員／非會員」狀態；
 * 頭像點了＝大頭照管理（共用 AvatarManageSheet）；職稱＝這個人的資料（會員寫會員中心、非會員寫人名簿），存檔時一起寫，只有超級管理員能改。 */
function SharerBox({ n, name, rank, title, host, ptitle, sync, onSync, rankOptions, onChange, onProfileTitle, onDone }: { n: number; name: string; rank: string; title: string; host?: boolean; /** 這次改過還沒存的職稱（沒改＝undefined）。 */ ptitle?: string; /** 勾了「同步更新獎銜」。 */ sync: boolean; onSync: (on: boolean) => void; rankOptions: SelectOption[]; onChange: (p: { name?: string; rank?: string; title?: string; host?: boolean }) => void; onProfileTitle: (t: string) => void; onDone?: () => void }) {
  const { c } = useTheme();
  const { member } = useSession();
  const isSuper = !!member?.titles.includes("超級管理員");
  const [focus, setFocus] = useState(false);
  // 關聯詞＝名字裡有打的字的，加上同音字／錯字（讀音全同、或 3 字以上只錯 1 字；杜杜龍 2026-12-15 方案 A）；伺服器已篩好，讀音相近但不相關的名字（打「陳怡傑」跳出陳宜觀、曾采婕）不會出現（2026-12-13）。
  const hints = useSuggestions(name, "sharer_name", focus);
  const [tick, setTick] = useState(0);
  const link = useSharerLink(name, tick);
  const [photos, setPhotos] = useState(false);
  // 自動帶入獎銜：查到才填（查不到不清掉已填的）；獎銜用代碼，沒有代碼就用中央名稱對回下拉選項。
  const fill = async (who: string) => {
    forgetSharerLink(who);
    setTick((t) => t + 1);
    try {
      const p = await api<{ rank: string; rankLabel: string; linked?: boolean }>("GET", `/admin/sharer-profile?name=${encodeURIComponent(who)}`);
      if (p.linked) return; // 已綁定會員：獎銜預設「跟著會員最新獎銜」（空白），不帶入
      const r = p.rank || rankOptions.find((o) => o.key && o.label === shortRank(p.rankLabel ?? ""))?.key || "";
      if (r) onChange({ name: who, rank: r });
    } catch {
      /* 帶不到就讓使用者自己填 */
    }
  };
  const nm = name.trim();
  const shownTitle = ptitle ?? (link ? mergeTitleText(link.profileTitle, link.linked ? "" : title) : title);
  const rankLabel = rank ? (rankOptions.find((o) => o.key === rank)?.label ?? "") : "";
  const latest = link?.latestRank ? shortRank(link.latestRank) : "";
  const latestKey = latest ? (rankOptions.find((o) => o.key && o.label === latest)?.key ?? "") : "";
  // 選的獎銜比他資料上目前的低（下拉選單照中央的階梯由低到高排）：同步勾選反灰、不能勾，但照樣顯示（杜杜龍 2026-12-21）。
  const idxOf = (k: string) => rankOptions.findIndex((o) => o.key === k);
  const lower = !!rank && !!latestKey && idxOf(rank) >= 0 && idxOf(rank) < idxOf(latestKey);
  useEffect(() => {
    if (lower && sync) onSync(false); // 先勾了再改成較低的獎銜：自動取消勾選，免得存檔被擋
  }, [lower, sync]); // eslint-disable-line react-hooks/exhaustive-deps
  const canTitle = isSuper && !!nm;
  // 同步更新獎銜（杜杜龍 2026-12-13 改成打勾）：勾了＝存檔時把這堂選的獎銜寫進這個人的資料（會員中心／人名簿）；
  // 比他資料上目前的獎銜低就不寫、整個存檔擋下並說明原因（後端檢查）。只有超級管理員能勾。
  const syncBox = nm ? (
    <View style={{ gap: 2 }}>
      <Check label="同步更新獎銜（把這個獎銜寫進他的資料）" value={sync && !!rank && !lower} disabled={!isSuper || !rank || lower} onChange={onSync} />
      <AppText variant="caption" tone="muted">
        {!isSuper ? "只有超級管理員可以寫入他的資料。" : !rank ? "先選獎銜才能同步。" : lower ? `選的獎銜比他資料上目前的「${latest}」低，獎銜不能往下改，所以不能同步。` : sync ? `按儲存後，他資料上的獎銜會改成「${rankLabel}」${latest ? `（目前：${latest}）` : ""}；比目前的低就不寫入。` : latest ? `他資料上目前的獎銜：${latest}` : "他資料上目前沒有獎銜。"}
      </AppText>
    </View>
  ) : null;
  return (
    <View style={[styles.box, { borderColor: c.accent, backgroundColor: c.surfaceMuted }]}>
      <View style={styles.dateHead}>
        <AppText variant="callout" style={{ flex: 1, fontWeight: "700" }}>
          {host ? `上台者 ${n}（主持人）` : `上台者 ${n}`}
        </AppText>
        {onDone ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`上台者 ${n} 填好了，收起`} onPress={onDone} style={[styles.doneBtn, { borderColor: c.accent }]}>
            <Icon name="checkmark" size={16} color={c.accentText} />
            <AppText variant="callout" style={{ color: c.accentText, fontWeight: "700" }}>
              完成
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.faceRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSuper && nm ? `管理「${nm}」的大頭照` : `${nm || "上台者"}的大頭照`}
          disabled={!(isSuper && nm)}
          onPress={() => setPhotos(true)}
          style={[styles.face, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          {link?.avatars.length ? <RotatingPhoto uris={link.avatars} size={FACE} label={`${nm}的大頭照`} /> : <Icon name="person" size={34} color={c.textMuted} />}
          {isSuper && nm ? (
            <View style={[styles.faceCam, { backgroundColor: c.accent }]}>
              <Icon name="camera" size={12} color="#fff" />
            </View>
          ) : null}
        </Pressable>
        <View style={{ flex: 1, gap: space.xs }}>
          <AppText variant="callout" tone="muted">
            姓名
          </AppText>
          <SuggestField value={name} onChange={(v) => onChange({ name: v })} onFocusChange={setFocus} placeholder="輸入一個字出現建議" accessibilityLabel={`上台者 ${n} 姓名`} maxLength={60} />
        </View>
      </View>
      {focus ? <SuggestList list={hints} q={name} onPick={(x) => (onChange({ name: x }), setFocus(false), void fill(x))} /> : null}
      {/* 真實姓名（杜杜龍 2026-12-13「真實名字的資料庫是共用同一個欄位」）：前台顯示這個人資料上的真實姓名，編輯頁也標出來，兩邊一致。 */}
      {nm && link?.shown && link.shown !== nm ? (
        <AppText variant="caption" tone="muted">{`前台顯示他的真實姓名「${link.shown}」（這個人的資料，要改請到他的個人頁編輯「真實姓名」）`}</AppText>
      ) : null}
      {nm && link ? <View style={{ flexDirection: "row" }}>{link.linked ? <Pill label="✓ 已綁定會員" tone="success" /> : <Pill label="非會員" tone="warning" />}</View> : null}
      {link?.linked ? (
        // 已綁定會員的獎銜（杜杜龍 2026-12-13 選 A 款）：勾「跟著會員最新獎銜」（預設、存空白）＝鎖住顯示會員最新獎銜、會員升階這堂跟著變；
        // 取消勾選＝打開下拉，自己選這堂當時的獎銜。
        <View style={{ gap: space.xs }}>
          <View style={styles.rankHead}>
            <AppText variant="callout" tone="muted" style={{ flex: 1 }}>
              獎銜
            </AppText>
            <Check label="跟著會員最新獎銜" value={!rank} onChange={(on) => onChange({ rank: on ? "" : latestKey || rankOptions.find((o) => o.key)?.key || "" })} />
          </View>
          {!rank ? (
            <View accessibilityLabel={`獎銜：${latest || "會員資料沒有獎銜"}（跟著會員最新獎銜，鎖住）`} style={[styles.lockBox, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
              <Icon name="lock-closed" size={16} color={c.textMuted} />
              <AppText variant="body" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                {latest ? `${latest}（會員最新）` : "（會員資料沒有獎銜）"}
              </AppText>
            </View>
          ) : (
            <>
              <Select label="" value={rank} options={rankOptions.filter((o) => o.key)} onChange={(v) => onChange({ rank: v })} />
              <AppText variant="caption" tone="muted">
                這堂固定顯示你選的獎銜（當時的獎銜），會員升階也不會變。
              </AppText>
              {/* 主持人（杜杜龍 2026-12-21）：一則教材可以同時有主持人和上台者，勾了就記成主持人，以後可篩選。 */}
      <Check label="這位是主持人" value={!!host} onChange={(v) => onChange({ host: v })} />
      {syncBox}
            </>
          )}
        </View>
      ) : (
        <View style={{ gap: 2 }}>
          <Select label="獎銜" value={rank} options={rankOptions} onChange={(v) => onChange({ rank: v })} />
          {nm && latest && latest !== rankLabel ? (
            <AppText variant="caption" tone="muted">
              {`人名簿上目前最新的獎銜：${latest}`}
            </AppText>
          ) : null}
          {syncBox}
        </View>
      )}
      <JobTitleField value={shownTitle} onChange={onProfileTitle} disabled={!canTitle} note={!nm ? "先填姓名，才能填職稱。" : !isSuper ? "職稱是這個人的資料，只有超級管理員可以修改。" : "職稱存在這個人的資料，改了全站他上台的教材一起變。"} />
      {photos ? <AvatarManageSheet name={nm} onClose={() => (setPhotos(false), forgetSharerLink(nm), setTick((t) => t + 1))} /> : null}
    </View>
  );
}

/** 收起時的一列文字：姓名・獎銜・職稱；職稱以這個人的資料為準（有改過還沒存的用改過的）。 */
function SharerSummary({ name, rank, title, ptitle, host }: { name: string; rank: string; title: string; ptitle?: string; host?: boolean }) {
  const link = useSharerLink(name);
  const t = ptitle ?? (link?.linked ? link.title : title.trim() || link?.profileTitle || "");
  return (
    <AppText variant="body" numberOfLines={1} style={{ flex: 1 }}>
      {name.trim() ? [host ? "主持人" : "", link?.shown || name.trim(), rank || (link?.linked && link.latestRank ? shortRank(link.latestRank) : ""), t].filter(Boolean).join("・") : "（還沒填姓名）"}
    </AppText>
  );
}

/**
 * 上台者清單（杜杜龍 2026-12-10）：「新增上台者」在最上面；填好的人收成一列（只能看：序號、姓名・獎銜・職稱），
 * 要改再按「編輯」；每列可以上下移動改順序（第 1 位＝主要上台者）、刪除。一次只展開一位，按新增時其他人自動收起。
 */
function SharerList({ list, onChange, rankOptions, ptitles, onProfileTitle, syncs, onSync }: { list: ExtraSharerInfo[]; onChange: (v: ExtraSharerInfo[]) => void; rankOptions: SelectOption[]; ptitles: LessonInfo["profileTitles"]; onProfileTitle: (name: string, title: string) => void; syncs: LessonInfo["rankSync"]; onSync: (name: string, on: boolean) => void }) {
  const { c } = useTheme();
  // 一開始：還沒填任何人＝第 1 位直接展開；已經有人＝全部收起。
  const [open, setOpen] = useState<number | null>(() => (list.some((x) => x.name.trim()) ? null : 0));
  const rows = list.length ? list : [{ name: "", rank: "", title: "" }];
  const put = (i: number, p: Partial<ExtraSharerInfo>) => onChange(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
    if (open === i) setOpen(j);
    else if (open === j) setOpen(i);
  };
  const remove = (i: number) => {
    onChange(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ name: "", rank: "", title: "" }]);
    setOpen((o) => (o == null ? null : o === i ? null : o > i ? o - 1 : o));
  };
  // 新增：先把沒填姓名的空白列清掉（第 1 位除外），其他人收起，新的一位展開在最後。
  const add = () => {
    const kept = rows.filter((x, j) => j === 0 || x.name.trim());
    onChange([...kept, { name: "", rank: "", title: "" }]);
    setOpen(kept.length);
  };
  const rankName = (k: string) => (k ? (rankOptions.find((o) => o.key === k)?.label ?? "") : "");
  return (
    <View style={{ gap: space.sm }}>
      <Button variant="secondary" icon="add" label={`新增上台者（目前 ${rows.filter((x) => x.name.trim()).length} 位）`} onPress={add} fullWidth />
      {rows.map((x, i) =>
        open === i ? (
          <SharerBox key={i} n={i + 1} name={x.name} rank={x.rank} title={x.title} host={x.host} ptitle={ptitles[nameKeyOf(x.name.trim())]?.title} sync={!!syncs[nameKeyOf(x.name.trim())]} onSync={(on) => onSync(x.name, on)} rankOptions={rankOptions} onChange={(p) => put(i, p)} onProfileTitle={(t) => onProfileTitle(x.name, t)} onDone={() => setOpen(null)} />
        ) : (
          <View key={i} style={[styles.sharerRow, { borderColor: c.border, backgroundColor: c.surface }]}>
            <AppText variant="callout" style={{ fontWeight: "700", color: c.accentText }}>
              {i + 1}
            </AppText>
            <SharerSummary name={x.name} rank={rankName(x.rank)} title={x.title} host={x.host} ptitle={ptitles[nameKeyOf(x.name.trim())]?.title} />
            <IconButton icon="arrow-up" label={`上台者 ${i + 1} 往上移`} onPress={i > 0 ? () => move(i, -1) : undefined} />
            <IconButton icon="arrow-down" label={`上台者 ${i + 1} 往下移`} onPress={i < rows.length - 1 ? () => move(i, 1) : undefined} />
            <IconButton icon="create-outline" label={`編輯上台者 ${i + 1}`} onPress={() => setOpen(i)} />
            <IconButton icon="trash-outline" label={`刪除上台者 ${i + 1}`} onPress={() => remove(i)} danger />
          </View>
        ),
      )}
    </View>
  );
}

export function LessonInfoFields({ course, lesson, block, value, onChange, titlePlaceholder, titleHint, onToggleFull, showOpenNew, titleExtra, extras }: {
  course: CourseDetail;
  /** 編輯中的教材；沒傳＝新增。 */
  lesson?: Lesson;
  /** 新增到哪個區塊（判斷「主題／總結」要取代哪一個）。 */
  block?: string;
  value: LessonInfo;
  onChange: (v: LessonInfo) => void;
  titlePlaceholder?: string;
  /** 標題下方的小字說明（例如「已自動填入連結的標題」）。 */
  titleHint?: string;
  /** 有傳＝顯示「完整版影片」勾選（只有新增連結教材）；由呼叫端把網址帶入同區塊其他教材的來源。 */
  onToggleFull?: (on: boolean) => void;
  /** 顯示「開新視窗下載」勾選（檔案與連結教材）。 */
  showOpenNew?: boolean;
  /** 標題下方的額外內容（例如「名稱使用檔案上傳日期」勾選）。 */
  titleExtra?: ReactNode;
  /** 有傳＝顯示「附件」欄（杜杜龍 2026-12-10）。 */
  extras?: { value: ExtraDraft[]; onChange: (v: ExtraDraft[]) => void };
}) {
  const { c } = useTheme();
  const rankOptions = useRankOptions();
  const set = (p: Partial<LessonInfo>) => onChange({ ...value, ...p });
  const peers = peersOf(course, lesson, block);
  // 課程清單類型（系列卡優先）：主題類＝「主題」一律打勾、變灰；短片類＝影片教材的「短片」一律打勾、變灰（杜杜龍 2026-12-07）。
  const listType = effListType(course);
  const forcedTheme = listType === "theme";
  const showShort = lesson?.isShort !== undefined;
  const amwayShort = lesson?.shortForced === "amway_learn"; // 安麗行動大學的連結：一律短片（杜杜龍 2026-12-11）
  const amwayLink = amwayShort || lesson?.linkType === "amway_learn"; // 「安麗行動大學」分類：連結來自 tw.click.amway.com 就自動打勾、不能改
  const forcedShort = showShort && (listType === "shorts" || amwayShort);
  const otherSpeaker = value.isSpeaker && !forcedTheme ? blockPeers(course, lesson, block).find((l) => l.isSpeaker) : undefined;
  const otherSummary = value.isSummary ? peers.find((l) => l.isSummary) : undefined;
  // 主講：整門課只能一堂（不分區塊），勾新的會取代原本那堂。
  const otherLead = value.isLead ? course.lessons.find((l) => l.isLead && l.id !== lesson?.id) : undefined;
  const courseDate = course.eventStart ?? undefined;
  const sharerCount = value.noSharer ? 0 : [value.sharer, ...value.extras.map((x) => x.name)].filter((x) => x.trim()).length;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <AppText variant="callout" tone="muted">
          標題
        </AppText>
        <TextInput {...NO_AUTOFILL}
          value={value.isFull ? FULL_TITLE : value.title}
          onChangeText={(v) => set({ title: v })}
          editable={!value.isFull}
          placeholder={titlePlaceholder ?? "教材名稱"}
          placeholderTextColor={c.textMuted}
          accessibilityLabel="標題"
          maxLength={80}
          style={[styles.input, type.body, { color: value.isFull ? c.textMuted : c.text, borderColor: c.border, backgroundColor: value.isFull ? c.surfaceMuted : c.surface }]}
        />
        {titleHint ? (
          <AppText variant="caption" tone="muted">
            {titleHint}
          </AppText>
        ) : null}
      </View>
      {titleExtra}
      {otherSpeaker ? <NoticeBox text={`目前「${otherSpeaker.title}」是主題，儲存後會改成這一個。`} /> : null}
      {otherLead ? <NoticeBox text={`目前「${otherLead.title}」是主講，儲存後會改成這一個。`} /> : null}
      {otherSummary ? <NoticeBox text={`目前「${otherSummary.title}」是總結，儲存後會改成這一個。`} /> : null}
      {/* 這幾個區塊彼此可以調整上下順序（超級管理員，杜杜龍 2026-12-11）；上面的標題欄固定在最前面。 */}
      <SettingsBlocks>
      <FormBlock collapsible title="教材屬性">
        {/* 「主題」「總結」「短片」同一列；主題、總結互斥；勾總結＝標題固定「總結」。短片只有影片教材才有。 */}
        <View style={{ gap: space.xs }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Check label="主講" value={value.isLead} onChange={(v) => set({ isLead: v })} />
            </View>
            <View style={{ flex: 1 }}>
              <Check label="主題" value={forcedTheme || value.isSpeaker} disabled={forcedTheme} onChange={(v) => set({ isSpeaker: v, ...(v ? { isSummary: false, isFull: false, fullMark: false } : {}) })} />
            </View>
            <View style={{ flex: 1 }}>
              <Check label="總結" value={value.isSummary} onChange={(v) => set({ isSummary: v, ...(v ? { isSpeaker: false, isFull: false, fullMark: false, ...(value.title.trim() ? {} : { title: SUMMARY_TITLE }) } : {}) })} />
            </View>
            {/* 不能用的功能保持顯示、灰色不能勾（杜杜龍 2026-12-11，畫面一致）：不是影片的教材「短片」也照樣顯示。 */}
            <View style={{ flex: 1 }}>
              <Check label="短片" value={showShort && (forcedShort || value.isShort)} disabled={!showShort || forcedShort} onChange={(v) => set({ isShort: v, shortManual: true })} />
            </View>
          </View>
          {forcedTheme ? <RedHint text={forcedHint(course, "主題")} /> : null}
          {forcedShort ? <RedHint text={amwayShort ? "安麗行動大學的連結一律是「短片」，不能取消（杜杜龍 2026-12-11）。" : forcedHint(course, "短片")} /> : null}
          {showShort && !forcedShort ? (
            value.shortManual ? (
              <View style={styles.autoRow}>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
                  「短片」是手動設定的，自動規則不會改它。
                </AppText>
                <Pressable accessibilityRole="button" accessibilityLabel="短片改回自動判斷" onPress={() => set({ shortManual: false, isShort: !!lesson?.isShort })} style={styles.autoBtn} hitSlop={8}>
                  <AppText variant="caption" tone="accent" style={{ fontWeight: "700" }}>
                    改回自動判斷
                  </AppText>
                </Pressable>
              </View>
            ) : (
              <AppText variant="caption" tone="muted">
                {lesson?.shortManual ? "儲存後「短片」改回由系統自動判斷。" : "「短片」由系統自動判斷（單一影片、片長未滿設定的分鐘數）；手動勾選或取消後，自動規則就不再改它。"}
              </AppText>
            )
          ) : !showShort ? (
            <AppText variant="caption" tone="muted">
              {lesson ? "「短片」只有影片教材可以設定（這則不是影片，所以是灰色）。" : "「短片」在新增之後，是影片教材才能設定。"}
            </AppText>
          ) : null}
        </View>
        {/* 「完整版影片」（杜杜龍 2026-12-13：新增與編輯都要能勾）：勾了＝播放清單封面右下角出現小箱子；與主題、總結互斥。
            新增連結教材時另外自動帶入同區塊影片的網址、名稱固定「完整版影片」（onToggleFull）；編輯時只改標記、名稱不動。 */}
        <Check
          label="完整版影片"
          value={value.isFull || value.fullMark}
          onChange={(v) => {
            if (onToggleFull) onToggleFull(v);
            else set({ fullMark: v, ...(v ? { isSpeaker: false, isSummary: false } : {}) });
          }}
        />
        {/* 「安麗行動大學」分類（杜杜龍 2026-12-11）：一律顯示、灰色不能手動改；連結來自 tw.click.amway.com 就自動打勾。 */}
        <View>
          <Check label="安麗行動大學" value={amwayLink} disabled onChange={() => undefined} />
          <AppText variant="caption" tone="muted">
            {amwayLink ? "這是安麗行動大學的連結：自動歸在「安麗行動大學」分類，算短片、不列進「附件」。" : "連結來自安麗行動大學（tw.click.amway.com）時會自動打勾，不能手動勾選。"}
          </AppText>
        </View>
        {/* 顯示在「列表」或「附件」二選一（杜杜龍 2026-12-19，取代「開新視窗下載」勾選；欄位仍是 lessons.open_new）：
            列表＝在課程列表裡直接播放／顯示；附件＝集中在「附件」分頁（檔案點了下載、網址開新網頁）。安麗行動大學的連結算短片，固定列表、灰色。 */}
        {showOpenNew ? (
          <View style={{ gap: space.xs }}>
            <AppText variant="callout">顯示在</AppText>
            <SegmentTabs
              options={[
                { key: "list", label: "列表", icon: "list-outline" },
                { key: "attach", label: "附件", icon: "attach-outline", ...(amwayLink ? { off: "安麗行動大學的連結算短片、不算附件，所以不能放「附件」。" } : {}) },
              ]}
              value={!amwayLink && value.openNew ? "attach" : "list"}
              onChange={(k) => set({ openNew: k === "attach" })}
            />
            <AppText variant="caption" tone="muted">
              {amwayLink
                ? "安麗行動大學的連結算短片、固定放在「列表」。"
                : lesson
                  ? "列表：在課程列表裡直接播放或顯示。附件：集中在「附件」分頁，檔案點了下載、網址開新網頁。"
                  : "列表：在課程列表裡直接播放或顯示。附件：集中在「附件」分頁，檔案點了下載、網址開新網頁。沒有特別選時：影片、音檔、YouTube、乾淨世界自動放列表，其他檔案與連結放附件。"}
            </AppText>
          </View>
        ) : null}
      </FormBlock>
      <SharerFields value={value} onChange={onChange} />
      <FormBlock collapsible title="活動日期">
        <View style={{ gap: space.xs }}>
          <View style={styles.dateHead}>
            <AppText variant="callout" tone="muted" style={{ flex: 1 }}>
              日期
            </AppText>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value.follow }} accessibilityLabel="日期同課程" onPress={() => (value.follow ? set({ follow: false }) : set({ follow: true, ...(courseDate ? { eventDate: courseDate } : {}) }))} style={styles.sameCheck}>
              <Icon name={value.follow ? "checkbox" : "square-outline"} size={28} color={value.follow ? c.accent : c.textMuted} />
              <AppText variant="body">同課程</AppText>
            </Pressable>
          </View>
          {value.follow ? (
            <AppText variant="body" tone="muted">
              {courseDate ? `${courseDate.replace(/-/g, "/")}（同課程日期）` : "同課程日期（課程還沒設定日期；課程設定後自動跟著）"}
            </AppText>
          ) : (
            <DateSelect value={value.eventDate} onChange={(d) => set({ eventDate: d })} />
          )}
        </View>
      </FormBlock>
      {extras ? (
        <FormBlock collapsible title={`附件（${extras.value.length} 個）`}>
          <ExtrasEditor value={extras.value} onChange={extras.onChange} />
        </FormBlock>
      ) : null}
      </SettingsBlocks>
    </View>
  );
}

const FACE = 56;
const styles = StyleSheet.create({
  faceRow: { flexDirection: "row", alignItems: "flex-end", gap: space.md },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  faceCam: { position: "absolute", right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
  rankHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  lockBox: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  autoRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  autoBtn: { minHeight: 32, justifyContent: "center" },
  dateHead: { flexDirection: "row", alignItems: "center" },
  sameCheck: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch, paddingLeft: space.sm },
  doneBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, paddingHorizontal: space.md, borderWidth: 1.5, borderRadius: radius.pill },
  sharerRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, paddingHorizontal: space.md, paddingVertical: space.xs, borderWidth: 1, borderRadius: radius.md },
  box: { borderWidth: 2, borderRadius: radius.lg, padding: space.md, gap: space.md },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});

/**
 * 上台者區塊（全站共用，杜杜龍 2026-12-21 抽出來）：教材編輯面板、完整版影片編輯面板都用這一份。
 * 每位上台者都可以勾「這位是主持人」（杜杜龍 2026-12-21，取代原本「完整版影片整區＝主持人」）。
 */
export function SharerFields({ value, onChange, label = "上台者" }: { value: LessonInfo; onChange: (v: LessonInfo) => void; label?: string }) {
  const rankOptions = useRankOptions();
  const set = (p: Partial<LessonInfo>) => onChange({ ...value, ...p });
  const sharerCount = value.noSharer ? 0 : [value.sharer, ...value.extras.map((x) => x.name)].filter((x) => x.trim()).length;
  return (
      <FormBlock collapsible title={value.noSharer ? `${label}（無）` : `${label}（${sharerCount} 位）`}>
        <Check label="無上台者" value={value.noSharer} onChange={(v) => set(v ? { noSharer: true, sharer: "", sharerRank: "", sharerTitle: "", extras: [] } : { noSharer: false })} />
        {value.noSharer ? null : (
          <>
        <SharerList
          rankOptions={rankOptions}
          list={[{ name: value.sharer, rank: value.sharerRank, title: value.sharerTitle, host: value.sharerHost }, ...value.extras]}
          onChange={(l) => set({ sharer: l[0]?.name ?? "", sharerRank: l[0]?.rank ?? "", sharerTitle: l[0]?.title ?? "", sharerHost: !!l[0]?.host, extras: l.slice(1) })}
          ptitles={value.profileTitles}
          syncs={value.rankSync}
          onSync={(who, on) => {
            const k = nameKeyOf(who.trim());
            const next = { ...value.rankSync };
            if (on && k) next[k] = who.trim();
            else delete next[k];
            set({ rankSync: next });
          }}
          // 改職稱＝改這個人的資料：記下來存檔時寫。這則教材上手動填的職稱不在這裡清（杜杜龍 2026-12-13 陳禎芬職稱遺失：
          // 前端先清、後端沒寫成就整個不見）；由後端確定寫進這個人的資料後才清（core/keywords.ts updateLesson）。
          onProfileTitle={(who, t) => {
            const k = nameKeyOf(who.trim());
            set({ profileTitles: { ...value.profileTitles, [k]: { name: who.trim(), title: t } } });
          }}
        />
          </>
        )}
      </FormBlock>
  );
}

/** 完整版影片只送上台者相關欄位（標題、日期等不動）。 */
export function sharerOnlyBody(v: LessonInfo, course: CourseDetail, lesson: Lesson): Record<string, unknown> {
  const all = lessonInfoBody(v, course, lesson);
  const keep = ["sharer", "sharerRank", "sharerTitle", "sharerHost", "extraSharers", "sharerProfiles", "sharerRanks"];
  return Object.fromEntries(Object.entries(all).filter(([k]) => keep.includes(k)));
}
