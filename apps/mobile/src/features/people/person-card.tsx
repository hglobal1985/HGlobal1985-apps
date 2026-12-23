import { afterSheetClose } from "@/lib/sheet-back";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { api, resolveUrl, type MemberCardView } from "@/api/client";
import { NameCardView } from "@/features/card/name-card";
import { LevelBubble, MemberHeader, seniorityYears } from "@/features/member-header";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { useTheme } from "@/theme/theme";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, Icon, LoadingLadybug } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { centerTitle } from "@/features/format";
import { flashText } from "@/ui/flash-notice";

/** 「認識他」頁（/people）回傳的資料裡，個人資訊卡用到的欄位。 */
export type PersonCardData = {
  name: string;
  legalName?: string | null;
  sub: string | null;
  code?: string | null;
  avatar: string | null;
  title?: string;
  photos?: string[];
  rank?: { rankLabel: string; rankBadge: string | null; rankBadgeArt: { width: number; height: number; top: number; bottom: number } | null } | null;
  card?: { joinDate: string | null; memberNo: string | null; center: string | null; system?: string | null } | null;
  nameCard?: MemberCardView | null;
  lists?: { title: string; url: string; count: number; coverMode: never; coverUrl: string | null; coverBgUrl: string | null; coverColor?: string | null; coverText?: string | null }[];
  sharer?: unknown;
};

/**
 * 個人資訊卡模組（杜杜龍 2026-12-16）：頁首（頭像／人物照、名字、獎銜、年資・編號・中心、職稱）＋個人名片（自我介紹、聯絡連結、主推清單）。
 * 「認識他」頁與 Line儲存櫃單一檔案分享頁共用同一份，樣式永遠一致；要改資訊卡只改這裡。
 */
export function PersonCard({ data, scale, onAvatarPress, onPress }: { data: PersonCardData; scale?: number; onAvatarPress?: (photo?: string) => void; onPress?: () => void }) {
  const lay = useLayout();
  const header = !!(data.sub || data.sharer);
  return (
    <View style={{ gap: space.md }}>
      {/* 沒綁定會員的分享者也顯示頁首（人物封面照、獎銜、職稱；杜杜龍 2026-12-07）。 */}
      {header ? (
        <MemberHeader
          member={{ sub: data.sub ?? "", name: data.name || "會員", legalName: data.legalName ?? null, role: "student", demo: false, rank: null, titles: [], reviewer: false, avatarUrl: data.avatar ? resolveUrl(data.avatar) : null, rankLabel: data.rank?.rankLabel ?? null, rankBadge: data.rank?.rankBadge ?? null, rankBadgeArt: data.rank?.rankBadgeArt ?? null, joinDate: data.card?.joinDate ?? null, memberNo: data.card?.memberNo ?? null, center: data.card?.center ?? null, system: data.card?.system ?? null } as never}
          scale={scale ?? (lay.large ? 1.15 : 1)}
          photos={data.photos?.length ? [...(data.avatar ? [data.avatar] : []), ...data.photos] : undefined}
          onAvatarPress={onAvatarPress}
          onPress={onPress}
          jobTitle={data.title}
        />
      ) : null}
      {/* 職稱放在資訊卡名字下一排（杜杜龍 2026-12-10）；沒有資訊卡時才單獨顯示。 */}
      {data.title && !header ? <AppText variant="callout" tone="muted">{data.title}</AppText> : null}
      {/* 個人名片（杜杜龍 2026-12-12）：會員沒寫就不顯示。 */}
      {/* 頻道訂閱（杜杜龍 2026-12-17）：頻道＝這位會員的 Line儲存櫃／個人資訊頁；整組置中的訂閱區塊（ChannelBlock）。 */}
      {header ? <ChannelBlock sub={data.sub} /> : null}
      {data.nameCard ? <NameCardView card={data.nameCard} lists={(data.lists ?? []) as never} /> : null}
    </View>
  );
}

/** 頻道狀態（杜杜龍 2026-12-17）：訂閱人數、我有沒有訂閱；帶 itemId 時一起有這個檔案的讚數。按鈕按了就生效（不再確認）。 */
type Channel = { subs: number; subscribed: boolean; self: boolean; faces?: { avatar: string; name: string }[]; likes?: number; liked?: boolean };
function useChannel(sub: string | null | undefined, itemId?: string) {
  const { member } = useSession();
  const { data } = useApi<Channel>(sub ? `/channel/${encodeURIComponent(sub)}${itemId ? `?item=${encodeURIComponent(itemId)}` : ""}` : null);
  const [st, setSt] = useState<Channel | null>(null);
  useEffect(() => setSt(data ?? null), [data]);
  // 訪客按讚（杜杜龍 2026-12-17）：伺服器只累計人數、不記是誰；「我按過了」只記在這支裝置的瀏覽器。
  const guestKey = itemId ? `locker.guestLike.${itemId}` : "";
  const guestLiked = () => {
    try {
      return !!guestKey && globalThis.localStorage?.getItem(guestKey) === "1";
    } catch {
      return false;
    }
  };
  useEffect(() => {
    if (!member && guestLiked()) setSt((p) => (p ? { ...p, liked: true } : p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, member]);
  const done = (r: Channel) => setSt((p) => ({ ...p, ...r }));
  const oops = (e: Error) => flashText(e.message || "沒有成功，請再試一次");
  const act = (path: string) => {
    if (!member) return flashText("請先登入");
    api<Channel>("POST", path).then(done, oops);
  };
  const like = () => {
    if (!itemId) return;
    const path = `/locker/items/${encodeURIComponent(itemId)}/like`;
    if (member) return act(path);
    const on = !(st?.liked ?? guestLiked());
    api<Channel>("POST", path, { on }).then((r) => {
      try {
        if (on) globalThis.localStorage?.setItem(guestKey, "1");
        else globalThis.localStorage?.removeItem(guestKey);
      } catch {
        /* 無痕模式存不了就只記在這次開啟期間 */
      }
      done({ ...r, liked: on });
    }, oops);
  };
  return {
    st,
    subscribe: () => (sub ? act(`/channel/${encodeURIComponent(sub)}/subscribe`) : undefined), // 自己可以訂閱自己（杜杜龍 2026-12-17）
    like,
  };
}
/** 訂閱鈕（膠囊）：還沒訂閱＝實心深色「訂閱」；已訂閱＝淡灰底＋鈴鐺「已訂閱」。自己的頻道也可以訂閱（杜杜龍 2026-12-17）。 */
function SubscribePill({ st, onPress, small, big, off }: { st: Channel | null; onPress: () => void; small?: boolean; /** 資訊卡下方置中的大按鈕。 */ big?: boolean; /** 不能用（保持顯示、灰色）。 */ off?: boolean }) {
  const { c } = useTheme();
  const on = !!st?.subscribed;
  const fg = on ? c.text : c.background;
  const h = big ? 44 : small ? 30 : 36;
  const fs = big ? 17 : small ? 12 : 14;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={on ? "已訂閱，按一下取消訂閱" : "訂閱這個頻道"} style={{ height: h, paddingHorizontal: big ? 16 : small ? 10 : 14, borderRadius: h / 2, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: on ? c.surfaceMuted : c.text, opacity: off ? 0.35 : 1 }}>
      {on ? (
        <Svg width={fs + 1} height={fs + 1} viewBox="0 0 24 24" fill="none" stroke={fg} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </Svg>
      ) : null}
      <AppText style={{ color: fg, fontSize: fs, lineHeight: fs + 2, fontWeight: "700" }}>{on ? "已訂閱" : "訂閱"}</AppText>
    </Pressable>
  );
}
/**
 * 加好友鈕（膠囊，杜杜龍 2026-12-18）：還不是好友＝「加好友」，按了就生效（互相加）並變成「聊天」；已經是好友＝「聊天」，按了進和他的聊天室。
 * 不能用的時候（自己、對方不是會員）保持顯示、灰色，按了說明原因。
 */
function FriendPill({ sub, onLeave }: { sub: string | null; onLeave?: () => void }) {
  const { c } = useTheme();
  const { member } = useSession();
  const self = !!sub && member?.sub === sub;
  const { data } = useApi<{ friend: boolean }>(sub && member && !self ? `/chat/friend/${encodeURIComponent(sub)}` : null);
  const [friend, setFriend] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setFriend(!!data?.friend), [data]);
  const off = !sub || self;
  const press = async () => {
    if (!sub) return flashText("他還不是行動大學的會員，還不能加好友");
    if (self) return flashText("這是你自己，不用加好友");
    if (!member) return flashText("請先登入");
    if (busy) return;
    setBusy(true);
    try {
      if (friend) {
        const r = await api<{ convId: number }>("POST", "/chat/open", { sub });
        // 在上拉面板裡（例如團隊成員面板）按「聊天」：先關面板、等它收起再進聊天室，面板才不會蓋在聊天室上面（杜杜龍 2026-12-18）。
        if (onLeave) {
          onLeave();
          afterSheetClose(() => router.push(`/chat/${r.convId}` as never));
        } else router.push(`/chat/${r.convId}` as never);
      } else {
        await api("POST", "/chat/friends", { sub });
        setFriend(true);
        flashText("已加為好友，再按一次就可以聊天");
      }
    } catch (e) {
      flashText((e as Error).message || "沒有成功，請再試一次");
    } finally {
      setBusy(false);
    }
  };
  const fg = friend ? c.text : c.background;
  return (
    <Pressable onPress={() => void press()} hitSlop={8} accessibilityRole="button" accessibilityLabel={friend ? "已經是好友，按一下和他聊天" : off ? "加好友（目前不能用）" : "加好友"} style={{ height: 44, paddingHorizontal: 16, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: friend ? c.surfaceMuted : c.text, opacity: off ? 0.35 : 1 }}>
      <Icon name={friend ? "chatbubble-ellipses-outline" : "person-add-outline"} size={18} color={fg} />
      <AppText style={{ color: fg, fontSize: 17, lineHeight: 19, fontWeight: "700" }}>{friend ? "聊天" : "加好友"}</AppText>
    </Pressable>
  );
}
/** 按讚鈕（膠囊）：線條大拇指＋讚數；按過＝綠色。檔案分享頁與Line雲端頻道共用（杜杜龍 2026-12-21：Line雲端頻道的讚和播放頁同一款）。 */
export function LikePill({ st, onPress }: { st: Pick<Channel, "liked" | "likes"> | null; onPress: () => void }) {
  const { c } = useTheme();
  const fg = st?.liked ? c.accent : c.text;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={st?.liked ? "已按讚，按一下收回" : "按讚"} style={{ height: 30, paddingHorizontal: 10, borderRadius: 15, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: c.surfaceMuted }}>
      <Svg width={16} height={16} viewBox="0 0 24 24" fill={st?.liked ? fg : "none"} fillOpacity={0.18} stroke={fg} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
      </Svg>
      {st?.likes ? <AppText style={{ color: fg, fontSize: 12, lineHeight: 14, fontWeight: "700" }}>{st.likes}</AppText> : null}
    </Pressable>
  );
}
type Subscriber = { sub: string; name: string; avatar: string | null; rankLabel: string | null; center: string | null; subscribed: boolean; self: boolean };
/** 訂閱者名單裡的一列：頭像＋本名＋獎銜，換行 中心；右邊可以直接訂閱他。點名字那一塊＝到他的公開資訊頁。 */
function SubscriberRow({ p, onGo }: { p: Subscriber; onGo: () => void }) {
  const { c } = useTheme();
  const { member } = useSession();
  const [on, setOn] = useState(p.subscribed);
  const toggle = () => {
    if (!member) return flashText("請先登入");
    api<Channel>("POST", `/channel/${encodeURIComponent(p.sub)}/subscribe`).then((r) => setOn(r.subscribed), (e: Error) => flashText(e.message || "沒有成功，請再試一次"));
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60, paddingVertical: space.xs }}>
      <Pressable onPress={onGo} accessibilityRole="link" accessibilityLabel={`看${p.name}的資訊頁`} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.md }}>
        <PersonAvatar url={p.avatar ? resolveUrl(p.avatar) : null} size={48} name={p.name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
            <AppText numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: "700" }}>{p.name}</AppText>
            {p.rankLabel ? <AppText numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: "#cc6c0c" }}>{p.rankLabel}</AppText> : null}
          </View>
          {p.center ? <AppText tone="muted" numberOfLines={1} style={{ fontSize: 13, lineHeight: 18 }}>{centerTitle(p.center)}</AppText> : null}
        </View>
      </Pressable>
      <SubscribePill st={{ subs: 0, subscribed: on, self: p.self, faces: [] }} onPress={toggle} />
      <View style={{ position: "absolute", left: 60, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />
    </View>
  );
}
/** 訂閱者名單（上拉面板）：只列出真的按過訂閱的會員，最新的在前。 */
function SubscribersSheet({ sub, onClose }: { sub: string; onClose: () => void }) {
  const { data } = useApi<{ list: Subscriber[] }>(`/channel/${encodeURIComponent(sub)}/subscribers`);
  const go = (s: string) => (onClose(), router.push({ pathname: "/people", params: { sub: s } } as never));
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">訂閱者</AppText>
      {!data ? <LoadingLadybug /> : data.list.length ? (
        <SheetScroll>
          {data.list.map((p) => <SubscriberRow key={p.sub} p={p} onGo={() => go(p.sub)} />)}
        </SheetScroll>
      ) : (
        <AppText tone="muted">還沒有會員按訂閱。</AppText>
      )}
    </BottomSheet>
  );
}
/**
 * 加好友＋訂閱＋訂閱數（共用模組，杜杜龍 2026-12-18；原本是 2026-12-17 的訂閱區塊，參考 YouTube 頻道頁）：整組左右置中。
 * 第一行＝「加好友」鈕＋訂閱鈕＋「N位訂閱者」，強制同一列（直式手機人數兩行「N位／訂閱者」，還放不下整列等比縮小）；第二行＝最新幾位訂閱者的小頭像，點了彈出訂閱者名單。
 * 凡是顯示某個人的畫面都用這一份（「認識他」頁、「我」頁…），不可以另外做。
 * 對方不是會員（sub 是空的）、或是自己：按鈕保持顯示、灰色，按了說明原因（不能用的功能不隱藏）。訪客也看得到，按了提示先登入。
 */
export function ChannelBlock({ sub, onLeave }: { sub: string | null | undefined; /** 放在上拉面板裡時傳「關閉面板」：按「聊天」會先關面板再進聊天室。 */ onLeave?: () => void }) {
  const id = sub || null;
  const ch = useChannel(id);
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  // 聊天通知「你的頻道有新的訂閱者」點過來（網址帶 subs=1）：直接打開訂閱者名單（杜杜龍 2026-12-23）。先把 subs 從網址拿掉再開，返回或重新整理不會又跳出來。
  const { subs: wantSubs } = useLocalSearchParams<{ subs?: string }>();
  useEffect(() => {
    if (wantSubs !== "1" || !id) return;
    router.setParams({ subs: undefined } as never);
    setTimeout(() => setOpen(true), 80); // 不可以在清除函式取消：上一行會馬上讓這個 effect 重跑
  }, [wantSubs, id]);
  const faces = ch.st?.faces ?? [];
  const F = 30;
  const { width: winW } = useWindowDimensions();
  const twoLine = winW < 600; // 直式手機
  const n = id ? (ch.st ? `${ch.st.subs}` : "") : "0";
  const subsText = n ? (twoLine ? `${n}位\n訂閱者` : `${n}位訂閱者`) : " ";
  const [rowW, setRowW] = useState(0);
  // 三塊各自的原本寬度（不縮），加起來＋間距＝這一列需要的寬度。
  const [parts, setParts] = useState([0, 0, 0]);
  const setPartW = (i: number, w: number) => setParts((p) => (Math.abs(p[i]! - w) < 0.5 ? p : p.map((x, j) => (j === i ? w : x))));
  const needW = parts[0]! + parts[1]! + parts[2]! + space.sm * 2;
  const fit = rowW && parts.every((w) => w > 0) && needW > rowW ? rowW / needW : 1;
  return (
    <View style={{ alignSelf: "stretch", alignItems: "center", gap: space.sm }}>
      {/* 這一列強制同一列、文字完整顯示（杜杜龍 2026-12-18）：按鈕維持原本大小；直式手機（窄螢幕）訂閱數改兩行「N位／訂閱者」；
          真的還放不下（很小的螢幕、至尊模式大字）才把整列等比例縮小，不會切掉字或變成「692…」。 */}
      <View onLayout={(e) => setRowW(e.nativeEvent.layout.width)} style={{ alignSelf: "stretch", alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, transform: [{ scale: fit }] }}>
          <View onLayout={(e) => setPartW(0, e.nativeEvent.layout.width)} style={{ flexShrink: 0 }}><FriendPill sub={id} onLeave={onLeave} /></View>
          <View onLayout={(e) => setPartW(1, e.nativeEvent.layout.width)} style={{ flexShrink: 0 }}><SubscribePill st={ch.st} onPress={id ? ch.subscribe : () => flashText("他還不是行動大學的會員，還不能訂閱")} big off={!id} /></View>
          <View onLayout={(e) => setPartW(2, e.nativeEvent.layout.width)} style={{ flexShrink: 0 }}>
            <AppText style={{ fontSize: 17, lineHeight: twoLine ? 20 : 24, fontWeight: "700", textAlign: twoLine ? "center" : "left" }}>{subsText}</AppText>
          </View>
        </View>
      </View>
      {faces.length ? (
        <Pressable onPress={() => setOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="看訂閱者名單" style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
          {faces.map((f, i) => (
            <View key={i} style={{ marginLeft: i ? -8 : 0, borderWidth: 2, borderColor: c.background, borderRadius: F / 2 + 2 }}>
              <PersonAvatar url={f.avatar ? resolveUrl(f.avatar) : null} size={F} name={f.name || "會員"} />
            </View>
          ))}
          <Icon name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      ) : null}
      {open && id ? <SubscribersSheet sub={id} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/** 依會員編號（sub）讀「認識他」的資料再顯示個人資訊卡；點名字區塊＝到他的「認識他」頁。訪客也看得到。 */
export function PersonCardBySub({ sub, compact, itemId }: { sub: string; /** 縮小版（檔案分享頁專用，高 50）。 */ compact?: boolean; /** 縮小版右邊的按讚鈕是讚哪個檔案。 */ itemId?: string }) {
  const { data } = useApi<PersonCardData & { choices?: unknown }>(sub ? `/people?sub=${encodeURIComponent(sub)}` : null);
  if (!data) return compact ? <View style={{ height: COMPACT_H }} /> : <LoadingLadybug />;
  if (data.choices) return null;
  const go = () => router.push((data.code ? `/${data.code}` : { pathname: "/people", params: { sub } }) as never);
  if (compact) return <PersonCardCompact data={data} onPress={go} itemId={itemId} />;
  return <PersonCard data={data} onPress={go} onAvatarPress={go} />;
}

const COMPACT_H = 50;
/**
 * 分享者頭像模組（檔案分享頁名片與Line雲端頻道共用，杜杜龍 2026-12-21）：有多張照片就輪播（一秒一張、順序隨機，和「認識他」頁同一個元件），
 * 沒有照片＝名字第一個字的圓形；右下角年資等級泡泡（level＝null 不顯示，例如不是會員）。要改頭像樣式只改這裡。
 */
export function SharerAvatar({ name, photos, size, level }: { name: string; photos: string[]; size: number; level: number | null }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size }}>
      {photos.length ? (
        <PersonAvatar url={photos[0]!} urls={photos} size={size} name={name} />
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
          <AppText style={{ fontWeight: "800" }}>{name.slice(0, 1)}</AppText>
        </View>
      )}
      {level !== null ? <LevelBubble scale={(0.8 * size) / 40} level={level} /> : null}
    </View>
  );
}
/**
 * 檔案分享頁（頻道）專用的縮小版名片卡，高 50。只有分享頁用；其他頁的資訊卡一律用上面的 PersonCard（全站統一），不要拿這個去取代。
 * 杜杜龍 2026-12-17 定案（取代同日較早的兩行版）：頭像（40，含等級泡泡）｜文字三行、行高最緊密（＝字的大小）：
 * 第一行 系統＋中心、第二行 名字・獎銜、第三行 N位訂閱者｜訂閱鈕、按讚鈕（YouTube 同款膠囊，線條圖示）。右邊不放獎章圖（杜杜龍 2026-12-17 移除）；年資等級泡泡縮成 0.8 倍。
 * 杜杜龍 2026-12-17 再改成兩行：第一行「名字・系統＋中心」（不寫「中心」兩個字、不顯示獎銜）、第二行「N位訂閱者」；兩行同顏色同大小（12 級灰字、不加粗不放大，杜杜龍 2026-12-17）。訂閱人數＝真正的訂閱人數（2026-12-18 撤銷從 688 起算）。
 * 點頭像或文字＝到「認識他」頁；職稱不在這張卡顯示（在「認識他」頁）。
 */
export function PersonCardCompact({ data, onPress, itemId }: { data: PersonCardData; onPress?: () => void; itemId?: string }) {
  const ch = useChannel(data.sub, itemId);
  const name = data.legalName || data.name || "會員";
  const DOT = "・";
  // 中心名稱不顯示後面的數字代碼（「新竹中心 122」→「新竹中心」）
  const center = (data.card?.center ?? "").replace(/\s*\d+\s*$/, "").replace(/中心$/, ""); // 一律不顯示「中心」兩個字（杜杜龍 2026-12-17）
  const line1 = [data.card?.system ?? "", center].filter(Boolean).join("");
  const photos = [...new Set([...(data.avatar ? [data.avatar] : []), ...(data.photos ?? [])])];
  const av = 40;
  const TXT = { fontSize: 12, lineHeight: 13 } as const;
  return (
    <View style={{ height: COMPACT_H, flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`分享者 ${name}，點了認識他`} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <SharerAvatar name={name} photos={photos} size={av} level={data.sub ? (seniorityYears(data.card?.joinDate) ?? 0) : null} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText tone="muted" numberOfLines={1} style={TXT}>{[name, line1].filter(Boolean).join(DOT)}</AppText>
          {data.sub ? <AppText tone="muted" numberOfLines={1} style={TXT}>{ch.st ? `${ch.st.subs}位訂閱者` : " "}</AppText> : null}
        </View>
      </Pressable>
      {data.sub ? <SubscribePill small st={ch.st} onPress={ch.subscribe} /> : null}
      {itemId ? <LikePill st={ch.st} onPress={ch.like} /> : null}
    </View>
  );
}
