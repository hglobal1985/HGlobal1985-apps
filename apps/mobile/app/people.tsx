import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { saveAlbumPos, setAlbumDirect } from "@/lib/album-memory";

import { showUrlAlias } from "@/lib/url-alias";

import { useEffect } from "react";
import { recallPerson, rememberPerson } from "@/features/people/people-codes";
import { PersonCourseRow, PersonLessonRow, PersonListRow } from "@/features/people/people-rows";
import { LIST_CARD } from "@/features/courses/compact-row";
import { FounderPill, MemberHeader } from "@/features/member-header";
import { AvatarPopover } from "@/features/people/avatar-popover";
import { NameCardView } from "@/features/card/name-card";
import { PageHeader } from "@/features/page-header";
import { conditionText } from "@/features/achievements/text";
import { dateOnly } from "@/features/format";
import { useLayout } from "@/theme/layout";
import { BadgeIcon } from "@/features/achievements/badge-icon";
import { useApi, useSession } from "@/state/session";
import { api, LOCKER_NAME, resolveUrl, type AssistMemberDetail, type MemberCardView } from "@/api/client";
import { AssistEditSheet, SharerDefaultsSheet } from "@/features/assist/assist-parts";
import type { SharerDefaultsDetail } from "@/features/assist/sharer-defaults-edit";
import { AvatarManageSheet } from "@/features/avatar/avatar-manage";
import { isSuperAdmin } from "@/lib/roles";
import { flashText } from "@/ui/flash-notice";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { BottomSheet } from "@/ui/bottom-sheet";
import { AppText, Card, EmptyState, ErrorView, LoadingView, Screen, SegmentTabs } from "@/ui";

type Course = { coverUrl?: string | null; id: string; title: string; total: number; done: number };
type Choices = { choices: { sub: string; name: string; avatar: string | null }[] };
type Ach = { id: string; name: string; icon: string; description: string; type: string; threshold: number; feature: string | null; courseTitle: string | null; lessonTitle: string | null; earnedAt: string };
type Person = {
  /** 非會員上台者的真實姓名（預設基本資料，杜杜龍 2026-12-10）。 */
  legalName?: string | null;
  title?: string;
  rank?: { rankLabel: string; rankBadge: string | null; rankBadgeArt: { width: number; height: number; top: number; bottom: number } | null } | null;
  lists?: { title: string; url: string; count: number; coverMode: never; coverUrl: string | null; coverBgUrl: string | null; coverColor?: string | null; coverText?: string | null }[];
  bookcase?: string | null;
  /** 這位會員的 Line儲存櫃網址路徑（TW9475831/LINE；沒有或不公開＝null）。 */
  lockerPath?: string | null;
  /** 個人名片（會員自己編排；沒寫過＝null）。 */
  nameCard?: MemberCardView | null;
  code?: string | null;
  name: string;
  sub: string | null;
  avatar: string | null;
  /** 頁首用人物封面照時，這個人全部的人物照（多張就輪播，杜杜龍 2026-12-08）；用會員頭像時是空的。 */
  photos?: string[];
  /** 點頭像彈出的小視窗（杜杜龍 2026-12-08）：會員頭像＋所有已裁切的人物照；albumFolder＝相簿裡他的資料夾。 */
  avatarPhotos?: string[];
  albumFolder?: string | null;
  /** 人物照網址 → 相簿裡那張原始照片的編號（點頭像直接看原始大圖）。 */
  albumPhotoOf?: Record<string, string>;
  /** 寰宇創辦人（金黃色膠囊）。 */
  founder?: boolean;
  /** 頭像資訊卡第二行（年資・會員編號・中心，杜杜龍 2026-12-07）；讀不到的項目是 null。 */
  card?: { joinDate: string | null; memberNo: string | null; center: string | null; system?: string | null } | null;
  self: boolean;
  /** 已註冊且已綁定上台者名字（面板上方身分標示用）。 */
  bound?: boolean;
  sharer: { lessons: { block: string | null; id: string; courseId: string; courseTitle: string; title: string; eventDate: string | null }[]; courses: number } | null;
  learner: { learning: Course[]; completed: Course[]; achievements: Ach[]; comments: { id: string; courseId: string; courseTitle: string; body: string; at: string }[] } | null;
};

/**
 * 會員個人頁（杜杜龍 2026-12-06）：從課程清單點分享者姓名旁的「認識他」進入。
 * 分類只有「分享者」「學員」兩個；沒有分享者紀錄就只剩學員內容、兩個標籤都不顯示。
 */
export default function PeopleScreen({ code }: { code?: string } = {}) {
  const { c } = useTheme();
  const { member } = useSession();
  const p = useLocalSearchParams<{ sub?: string; name?: string; code?: string; preview?: string }>();
  const wanted = code ?? p.code;
  // 沒帶任何參數（例如從通知頁、底部「課程」分頁回到這一頁時導覽把參數弄丟了）：直接回課程頁，不顯示錯誤（杜杜龍 2026-12-06 回報）。
  const given = wanted ? (recallPerson(wanted) ?? `code=${encodeURIComponent(wanted)}`) : p.sub ? `sub=${encodeURIComponent(p.sub)}` : p.name ? `name=${encodeURIComponent(p.name)}` : "";
  const q = given;
  const { data, error, loading, reload } = useApi<Person & Choices>(q ? `/people?${q}` : null); // 訪客也可以看（杜杜龍 2026-12-12）
  const lay = useLayout();
  const [ach, setAch] = useState<Ach | null>(null);
  const [avOpen, setAvOpen] = useState(false);
  // 超級管理員特權（杜杜龍 2026-12-10）：點別人的名字區塊＝幫他改完整基本資料（中央代改，權限由中央把關）；點頭像維持看大頭照。
  const [editing, setEditing] = useState<AssistMemberDetail | null>(null);
  // 超級管理員點頭像＝變更、編輯、新增這個人的人物照（杜杜龍 2026-12-10；和本人在「我」頁點頭像同一個規則）。
  const [photoEdit, setPhotoEdit] = useState(false);
  // 一般會員點頁首頭像（杜杜龍 2026-12-13）：直接到相簿「人物封面照」打開正在顯示的那張原始大圖，按 ✕ 回到這一頁；
  // 找不到對應的原始照片（例如會員頭像）時，照舊彈出所有大頭照的小視窗。
  const openOriginal = (photo?: string) => {
    const id = photo ? data?.albumPhotoOf?.[photo] : undefined;
    if (!id || !data?.albumFolder) return setAvOpen(true);
    saveAlbumPos({ group: "person", folder: data.albumFolder, photo: id, mode: "photo" });
    setAlbumDirect(`photo:${id}`);
    router.push("/finder");
  };
  const superAdmin = isSuperAdmin(member);
  const openEdit = (sub: string) =>
    void api<AssistMemberDetail>("GET", `/assist/member/${encodeURIComponent(sub)}`)
      .then(setEditing)
      .catch((e: unknown) => flashText(e instanceof Error ? e.message : "讀不到這位會員的資料"));
  // 沒綁定會員的上台者（非會員）：超級管理員點名字或獎銜＝改他的預設基本資料（杜杜龍 2026-12-10，同一個會員資料共用模組）。
  const [sharerEdit, setSharerEdit] = useState<SharerDefaultsDetail | null>(null);
  const openSharerEdit = (name: string) =>
    void api<SharerDefaultsDetail>("GET", `/admin/sharers/defaults?name=${encodeURIComponent(name)}`)
      .then(setSharerEdit)
      .catch((e: unknown) => flashText(e instanceof Error ? e.message : "讀不到這位上台者的資料"));
  const [tab, setTab] = useState<"sharer" | "learn" | "lists" | "comments" | "badges">("sharer");
  // 網址列改成這個人的網址（會員編號或 speaker 臨時網址），不留 /people?name=…（杜杜龍 2026-12-06 回報網址不正確）。
  useEffect(() => {
    if (data?.code && !data.choices) rememberPerson(data.code, data.sub ? `sub=${encodeURIComponent(data.sub)}` : `name=${encodeURIComponent(data.name)}`);
  }, [data]);
  const aliasCode = data && !("choices" in data && data.choices) ? data.code : null;
  useEffect(() => {
    if (aliasCode) showUrlAlias(`/${aliasCode}`);
  }, [aliasCode]);
  if (!q) return <Redirect href="/courses" />;

  if (error && !data) return <Screen><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data || loading) return <Screen><LoadingView /></Screen>;
  // 自己的個人頁＝底部選單「我」（杜杜龍 2026-12-07：個人資訊卡、學習中、清單、書櫃、報名紀錄合併成唯一的窗口）。
  if (data.self && !data.choices && !p.preview) return <Redirect href={(data.sharer ? { pathname: "/learning", params: { tab: "stage" } } : "/learning") as never} />;
  // 夫妻共用同一個編號：兩位都列出來讓使用者選。
  if (data.choices)
    return (
      <Screen>
        <AppText variant="title">這個編號有兩位會員</AppText>
        <Card style={LIST_CARD}>
          {data.choices.map((m) => (
            <Pressable key={m.sub} accessibilityRole="button" onPress={() => router.replace(`/people?sub=${encodeURIComponent(m.sub)}`)} style={[styles.row, { borderColor: c.border }]}>
              <AppText style={{ flex: 1 }}>{m.name}</AppText>
            </Pressable>
          ))}
        </Card>
      </Screen>
    );
  const hasSharer = !!data.sharer;
  const hasLearner = !!data.learner;
  const hasBadges = !!data.learner?.achievements.length;
  // 標籤：分享者、學員、播放清單；只有一類內容時，標籤列整個隱藏。
  // 標籤（強制同一列）：分享者、學習、清單、留言、成就（杜杜龍 2026-12-06）。清單一律顯示；沒有分享者紀錄就不顯示「分享者」。
  const tabs = ([hasSharer && { key: "sharer", label: "上台" }, hasLearner && { key: "learn", label: "學習" }, (!!data.sub) && { key: "lists", label: "清單" }, hasLearner && { key: "comments", label: "留言" }, hasBadges && { key: "badges", label: "成就" }].filter(Boolean)) as { key: "sharer" | "learn" | "lists" | "comments" | "badges"; label: string }[];
  const cur = tabs.find((t) => t.key === tab)?.key ?? tabs[0]?.key;
  const open = (id: string) => router.push(`/course/${id}`);
  const courseRow = (x: Course) => <PersonCourseRow key={x.id} course={x} />; // 不顯示幾分之幾（杜杜龍 2026-12-06）
  const pagePath = data.code ? `/${data.code}` : `/people?name=${encodeURIComponent(data.name)}`;
  return (
    <>
    <PageHeader title={data.legalName || data.name || "會員"} path={pagePath} addToList={data.code ? { kind: "person", ref: data.code, ref2: (data.name || "").slice(0, 40) } : undefined} shareTitle={data.legalName || data.name || "會員"} backTo="/courses" />
    <Screen wide header={false}>
      {/* 沒綁定會員的分享者也顯示頁首（人物封面照、獎銜、職稱；杜杜龍 2026-12-07：從「人物」名片點進來要看到一樣的個人資訊）。 */}
      {data.sub || data.sharer ? <MemberHeader member={{ sub: data.sub ?? "", name: data.name || "會員", legalName: data.legalName ?? null, role: "student", demo: false, rank: null, titles: [], reviewer: false, avatarUrl: data.avatar ? resolveUrl(data.avatar) : null, rankLabel: data.rank?.rankLabel ?? null, rankBadge: data.rank?.rankBadge ?? null, rankBadgeArt: data.rank?.rankBadgeArt ?? null, joinDate: data.card?.joinDate ?? null, memberNo: data.card?.memberNo ?? null, center: data.card?.center ?? null, system: data.card?.system ?? null } as never} scale={lay.large ? 1.15 : 1} photos={data.photos?.length ? [...(data.avatar ? [data.avatar] : []), ...data.photos] : undefined} onAvatarPress={superAdmin && data.name ? () => setPhotoEdit(true) : data.avatarPhotos?.length || data.photos?.length ? (photo) => openOriginal(photo) : undefined} onPress={superAdmin && data.sub ? () => openEdit(data.sub!) : superAdmin && data.name ? () => openSharerEdit(data.name) : undefined} jobTitle={data.title} /> : null}
      {data.founder ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}><FounderPill /></View> : null}
      {avOpen && data.avatarPhotos?.length ? <AvatarPopover name={data.name} photos={data.avatarPhotos} albumFolder={data.albumFolder ?? null} onClose={() => setAvOpen(false)} /> : null}
      {photoEdit ? <AvatarManageSheet name={data.name} onClose={() => (setPhotoEdit(false), reload())} /> : null}
      {sharerEdit ? <SharerDefaultsSheet showStatus={superAdmin} detail={sharerEdit} avatarUrl={data.avatar ? resolveUrl(data.avatar) : null} onClose={() => setSharerEdit(null)} onSaved={() => (setSharerEdit(null), reload())} /> : null}
      {editing ? <AssistEditSheet member={editing} status={superAdmin ? (data.bound ? "bound" : "member") : undefined} rankOptions={editing.rankOptions} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), reload())} /> : null}
      {/* 職稱改放在資訊卡名字下一排、不顯示「職稱：」（杜杜龍 2026-12-10）；沒有資訊卡時才單獨顯示。 */}
      {data.title && !(data.sub || data.sharer) ? <AppText variant="callout" tone="muted">{data.title}</AppText> : null}
      {/* 個人名片（杜杜龍 2026-12-12）：自我介紹、聯絡連結、主推清單與課程；會員沒寫就不顯示。 */}
      {data.nameCard ? <NameCardView card={data.nameCard} lists={(data.lists ?? []) as never} /> : null}
      {/* 儲存櫃與書櫃的入口放同一列、各佔一半（杜杜龍 2026-12-12 健康檢查：原本兩個各佔一整列，把下面的內容往下推）；只有一個時佔滿整列。 */}
      {data.lockerPath || data.bookcase ? (
        <View style={{ flexDirection: "row", gap: space.sm }}>
          {data.lockerPath ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`他的${LOCKER_NAME}`} onPress={() => router.push(`/${data.lockerPath}` as never)} style={[styles.row, styles.entry, { borderColor: c.accent }]}>
              <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontWeight: "800" }}>🗂️ 他的{LOCKER_NAME}</AppText>
            </Pressable>
          ) : null}
          {data.bookcase ? (
            <Pressable accessibilityRole="button" accessibilityLabel="他的書櫃" onPress={() => router.push(`/${data.bookcase}/bookcase` as never)} style={[styles.row, styles.entry, { borderColor: c.accent }]}>
              <AppText numberOfLines={1} style={{ fontWeight: "800" }}>📚 他的書櫃</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {tabs.length > 1 ? <SegmentTabs value={cur!} onChange={setTab} options={tabs} /> : null}
      {cur === "lists" && !data.lists?.length ? <AppText tone="muted" style={{ textAlign: "center" }}>還沒有播放清單</AppText> : null}
      {cur === "lists" && data.lists?.length ? (
        <Card style={LIST_CARD}>
          {data.lists.map((l) => <PersonListRow key={l.url} l={l} />)}
        </Card>
      ) : null}
      {cur === "sharer" && data.sharer ? (
        <Card style={LIST_CARD}>
          {data.sharer.lessons.map((l) => <PersonLessonRow key={l.id} l={l} />)}
        </Card>
      ) : null}
      {cur === "learn" && data.learner ? (
        <View style={{ gap: space.md }}>
          <AppText variant="headline">{`學習中（${data.learner.learning.length}）`}</AppText>
          {data.learner.learning.length ? <Card style={LIST_CARD}>{data.learner.learning.map(courseRow)}</Card> : <AppText tone="muted">目前沒有學習中的課程</AppText>}
          <AppText variant="headline">{`已完成（${data.learner.completed.length}）`}</AppText>
          {data.learner.completed.length ? <Card style={LIST_CARD}>{data.learner.completed.map(courseRow)}</Card> : <AppText tone="muted">還沒有完成的課程</AppText>}
        </View>
      ) : null}
      {cur === "comments" && data.learner ? (
        <View style={{ gap: space.md }}>
          {data.learner.comments.length ? (
            <Card style={LIST_CARD}>
              {data.learner.comments.map((m) => (
                <Pressable key={m.id} accessibilityRole="button" onPress={() => open(m.courseId)} style={[styles.row, { borderColor: c.border, flexDirection: "column", alignItems: "flex-start", gap: 2 }]}>
                  <AppText>{m.body}</AppText>
                  <AppText variant="caption" tone="muted">{`${m.courseTitle}·${m.at.slice(0, 10)}`}</AppText>
                </Pressable>
              ))}
            </Card>
          ) : <AppText tone="muted">還沒有留言</AppText>}
        </View>
      ) : null}
      {cur === "badges" && data.learner ? (
        <View style={{ gap: space.md }}>
          {data.learner.achievements.length ? (
            <View style={styles.badges}>
              {data.learner.achievements.map((a) => (
                <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`${a.name}，查看完成條件`} onPress={() => setAch(a)} style={styles.badge}>
                  <BadgeIcon icon={a.icon} size={44} />
                  <AppText variant="caption" numberOfLines={2} style={{ textAlign: "center" }}>{a.name}</AppText>
                </Pressable>
              ))}
            </View>
          ) : <AppText tone="muted">還沒有成就</AppText>}
        </View>
      ) : null}
      {!tabs.length ? <EmptyState icon="person-outline" title="沒有更多資料" body="這位目前沒有可以顯示的內容。" /> : null}
    </Screen>
    {ach ? (
      <BottomSheet onClose={() => setAch(null)}>
        <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.md }}>
          <BadgeIcon icon={ach.icon} size={72} />
          <AppText variant="headline" style={{ textAlign: "center" }}>{ach.name}</AppText>
          <AppText tone="muted" style={{ textAlign: "center" }}>{ach.description || conditionText(ach.type as never, ach.threshold, ach.courseTitle, ach.feature ?? undefined, ach.lessonTitle)}</AppText>
          <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{ach.earnedAt ? `${dateOnly(ach.earnedAt)} 取得` : "已取得"}</AppText>
        </View>
      </BottomSheet>
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.md },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  entry: { flex: 1, minWidth: 0, justifyContent: "center", borderWidth: 1, borderBottomWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  hero: { alignItems: "center", gap: 4, paddingVertical: space.md },
  avatarBig: { width: 96, height: 96, borderRadius: 48 },
  shareBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 20, minHeight: 44, marginTop: space.sm },
  play: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  badge: { width: 76, alignItems: "center", gap: 4, borderRadius: radius.md },
});
