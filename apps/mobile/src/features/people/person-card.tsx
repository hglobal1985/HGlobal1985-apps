import { router } from "expo-router";
import { Image, Pressable, View } from "react-native";
import { resolveUrl, type MemberCardView } from "@/api/client";
import { NameCardView } from "@/features/card/name-card";
import { LevelBubble, MemberHeader, seniorityYears } from "@/features/member-header";
import { RankBadge } from "@/features/rank-badge";
import { splitTitles } from "@/lib/rotate";
import { useTheme } from "@/theme/theme";
import { useApi } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, LoadingLadybug } from "@/ui";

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
      {data.nameCard ? <NameCardView card={data.nameCard} lists={(data.lists ?? []) as never} /> : null}
    </View>
  );
}

/** 依會員編號（sub）讀「認識他」的資料再顯示個人資訊卡；點名字區塊＝到他的「認識他」頁。訪客也看得到。 */
export function PersonCardBySub({ sub, compact }: { sub: string; /** 縮小版（檔案分享頁專用，高 50）。 */ compact?: boolean }) {
  const { data } = useApi<PersonCardData & { choices?: unknown }>(sub ? `/people?sub=${encodeURIComponent(sub)}` : null);
  if (!data) return compact ? <View style={{ height: COMPACT_H }} /> : <LoadingLadybug />;
  if (data.choices) return null;
  const go = () => router.push((data.code ? `/${data.code}` : { pathname: "/people", params: { sub } }) as never);
  if (compact) return <PersonCardCompact data={data} onPress={go} />;
  return <PersonCard data={data} onPress={go} onAvatarPress={go} />;
}

const COMPACT_H = 50;
/**
 * 檔案分享頁專用的縮小版名片卡（杜杜龍 2026-12-17 看模擬圖後定案：第四款、高 50、頭像在左、右側獎章、不要左邊綠線）。
 * 一列：頭像（含等級泡泡）｜第一行 名字＋獎銜＋中心、第二行 職稱（一行，放不下顯示…）｜獎章。整列點了到「認識他」頁。
 * 只有分享頁用；其他頁的資訊卡一律用上面的 PersonCard（全站統一），不要拿這個去取代。
 */
export function PersonCardCompact({ data, onPress }: { data: PersonCardData; onPress?: () => void }) {
  const { c, scheme } = useTheme();
  const name = data.legalName || data.name || "會員";
  const titles = splitTitles(data.title).join("、");
  const av = 44;
  const dark = scheme === "dark";
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`分享者 ${name}，點了認識他`} style={{ height: COMPACT_H, flexDirection: "row", alignItems: "center", gap: space.sm }}>
      <View style={{ width: av, height: av }}>
        {data.avatar ? (
          <Image source={{ uri: resolveUrl(data.avatar) }} style={{ width: av, height: av, borderRadius: av / 2, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors />
        ) : (
          <View style={{ width: av, height: av, borderRadius: av / 2, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
            <AppText style={{ fontWeight: "800" }}>{name.slice(0, 1)}</AppText>
          </View>
        )}
        {data.sub ? <LevelBubble level={seniorityYears(data.card?.joinDate) ?? 0} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText numberOfLines={1} style={{ fontWeight: "800", fontSize: 17, lineHeight: 24, flexShrink: 0, maxWidth: "50%" }}>{name}</AppText>
          {data.rank?.rankLabel ? (
            <View style={{ flexShrink: 0, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, borderWidth: 1, borderColor: dark ? "#6b5424" : "#e6c28a", backgroundColor: dark ? "#3a2e17" : "#fff4e0" }}>
              <AppText numberOfLines={1} style={{ fontSize: 11, lineHeight: 15, color: dark ? "#f0a050" : "#cc6c0c" }}>{data.rank.rankLabel.replace(/\s+/g, "・")}</AppText>
            </View>
          ) : null}
          {data.card?.center ? <AppText tone="muted" numberOfLines={1} style={{ fontSize: 13, flexShrink: 1 }}>{data.card.center}</AppText> : null}
        </View>
        {titles ? <AppText tone="muted" numberOfLines={1} style={{ fontSize: 12, lineHeight: 18 }}>{titles}</AppText> : null}
      </View>
      {data.rank?.rankBadge ? (
        <View pointerEvents="none" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <View style={{ transform: [{ scale: 0.72 }] }}>
            <RankBadge url={data.rank.rankBadge} label={data.rank.rankLabel} art={data.rank.rankBadgeArt} layoutHeight={44} />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}
