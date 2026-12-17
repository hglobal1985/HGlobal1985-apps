import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { api, resolveUrl, type MemberCardView } from "@/api/client";
import { NameCardView } from "@/features/card/name-card";
import { LevelBubble, MemberHeader, seniorityYears } from "@/features/member-header";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { useTheme } from "@/theme/theme";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, LoadingLadybug } from "@/ui";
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
          below={data.sub ? <ChannelUnder sub={data.sub} /> : undefined}
        />
      ) : null}
      {/* 職稱放在資訊卡名字下一排（杜杜龍 2026-12-10）；沒有資訊卡時才單獨顯示。 */}
      {data.title && !header ? <AppText variant="callout" tone="muted">{data.title}</AppText> : null}
      {/* 個人名片（杜杜龍 2026-12-12）：會員沒寫就不顯示。 */}
      {/* 頻道訂閱（杜杜龍 2026-12-17）：頻道＝這位會員的 Line儲存櫃／個人資訊頁；訂閱鈕與訂閱人數放在頭像正下方（MemberHeader 的 below）。 */}
      {data.nameCard ? <NameCardView card={data.nameCard} lists={(data.lists ?? []) as never} /> : null}
    </View>
  );
}

/** 頻道狀態（杜杜龍 2026-12-17）：訂閱人數、我有沒有訂閱；帶 itemId 時一起有這個檔案的讚數。按鈕按了就生效（不再確認）。 */
type Channel = { subs: number; subscribed: boolean; self: boolean; likes?: number; liked?: boolean };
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
    subscribe: () => (st?.self ? flashText("這是你自己的頻道") : sub ? act(`/channel/${encodeURIComponent(sub)}/subscribe`) : undefined),
    like,
  };
}
/** 訂閱鈕（膠囊）：還沒訂閱＝實心深色「訂閱」；已訂閱＝淡灰底＋鈴鐺「已訂閱」；自己的頻道＝灰色不能按（按了說明原因）。 */
function SubscribePill({ st, onPress, small, plain }: { st: Channel | null; onPress: () => void; small?: boolean; /** 不畫鈴鐺（頭像正下方很窄，放不下）。 */ plain?: boolean }) {
  const { c } = useTheme();
  const on = !!st?.subscribed;
  const off = !!st?.self;
  const fg = off ? c.textMuted : on ? c.text : c.background;
  const h = small ? 30 : 36;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={on ? "已訂閱，按一下取消訂閱" : "訂閱這個頻道"} style={{ height: h, paddingHorizontal: plain ? 8 : small ? 10 : 14, borderRadius: h / 2, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: off || on ? c.surfaceMuted : c.text, opacity: off ? 0.6 : 1 }}>
      {on && !plain ? (
        <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={fg} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </Svg>
      ) : null}
      <AppText style={{ color: fg, fontSize: small ? 12 : 14, lineHeight: small ? 14 : 16, fontWeight: "700" }}>{on ? "已訂閱" : "訂閱"}</AppText>
    </Pressable>
  );
}
/** 按讚鈕（膠囊）：線條大拇指＋讚數；按過＝綠色。 */
function LikePill({ st, onPress }: { st: Channel | null; onPress: () => void }) {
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
/**
 * 頭像正下方的訂閱區（杜杜龍 2026-12-17）：訂閱鈕在上，訂閱人數在按鈕正下方分兩行（「678位」／「訂閱者」）。
 * 「認識他」頁與自己的「我」頁共用同一份，排版一致；自己的頻道＝按鈕灰色不能按（按了說明原因）。訪客也看得到人數。
 */
export function ChannelUnder({ sub }: { sub: string }) {
  const ch = useChannel(sub);
  const T = { fontSize: 12, lineHeight: 15, textAlign: "center" as const };
  return (
    <View style={{ alignItems: "center", gap: 3 }}>
      <SubscribePill st={ch.st} onPress={ch.subscribe} small plain />
      <View accessibilityRole="text" accessibilityLabel={ch.st ? `${ch.st.subs}位訂閱者` : undefined}>
        <AppText tone="muted" numberOfLines={1} style={T}>{ch.st ? `${ch.st.subs}位` : " "}</AppText>
        <AppText tone="muted" numberOfLines={1} style={T}>訂閱者</AppText>
      </View>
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
 * 檔案分享頁（頻道）專用的縮小版名片卡，高 50。只有分享頁用；其他頁的資訊卡一律用上面的 PersonCard（全站統一），不要拿這個去取代。
 * 杜杜龍 2026-12-17 定案（取代同日較早的兩行版）：頭像（40，含等級泡泡）｜文字三行、行高最緊密（＝字的大小）：
 * 第一行 系統＋中心、第二行 名字・獎銜、第三行 N位訂閱者｜訂閱鈕、按讚鈕（YouTube 同款膠囊，線條圖示）。右邊不放獎章圖（杜杜龍 2026-12-17 移除）；年資等級泡泡縮成 0.8 倍。
 * 杜杜龍 2026-12-17 再改成兩行：第一行「名字・系統＋中心」（不寫「中心」兩個字、不顯示獎銜）、第二行「N位訂閱者」；兩行同顏色同大小（12 級灰字、不加粗不放大，杜杜龍 2026-12-17）。訂閱人數由後端從 688 起算。
 * 點頭像或文字＝到「認識他」頁；職稱不在這張卡顯示（在「認識他」頁）。
 */
export function PersonCardCompact({ data, onPress, itemId }: { data: PersonCardData; onPress?: () => void; itemId?: string }) {
  const { c } = useTheme();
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
        <View style={{ width: av, height: av }}>
          {/* 大頭照：有多張就輪播（一秒一張、順序隨機，和「認識他」頁同一個元件） */}
          {photos.length ? (
            <PersonAvatar url={photos[0]!} urls={photos} size={av} name={name} />
          ) : (
            <View style={{ width: av, height: av, borderRadius: av / 2, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
              <AppText style={{ fontWeight: "800" }}>{name.slice(0, 1)}</AppText>
            </View>
          )}
          {data.sub ? <LevelBubble scale={0.8} level={seniorityYears(data.card?.joinDate) ?? 0} /> : null}
        </View>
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
