import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import type { Member } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { AvatarSheet } from "@/features/avatar/avatar-part";
import { BADGE_SIZE, BADGE_W, RankBadge } from "./rank-badge";

/** 至尊模式頁獎章放大倍數（杜杜龍 2026-11-26：1.4→1.8，圖案本身只佔畫布約 64% 高，原本太小）。 */
const BADGE_STACK_SCALE = 1.8;
const AVATAR = 56; // 大頭照尺寸（杜杜龍 2026-12-07 預覽圖：48→56）；徽章在版面上只佔這個高度

/** 年資（杜杜龍 2026-12-07）：用加入日期（"YYYY-MM-DD"）推算到今天（台灣時間）滿幾年；未滿 1 年顯示「未滿1年」，沒填或格式不對回空字串。 */
export function seniorityText(joinDate: string | null | undefined, now = Date.now()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joinDate ?? "");
  if (!m) return "";
  const today = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const [ty, tmd] = [Number(today.slice(0, 4)), today.slice(5)];
  const y = ty - Number(m[1]) - (tmd < `${m[2]}-${m[3]}` ? 1 : 0);
  if (y < 0) return "";
  return y >= 1 ? `${y}年` : "未滿1年";
}

/** 頭像資訊卡第二行：「年資・會員編號・中心」（會員編號不含國碼、只有第一組；沒有的項目就不顯示，全部沒有＝空字串）。 */
export function memberInfoLine(m: { joinDate?: string | null; memberNo?: string | null; center?: string | null }): string {
  return [seniorityText(m.joinDate), (m.memberNo ?? "").replace(/^[A-Za-z]{2}/, ""), m.center ?? ""].filter((x) => x && x.trim()).join("・");
}

/**
 * 會員頭像資訊卡（全站共用，杜杜龍 2026-12-07 改版）：頭像在左；右邊第一行「名字＋獎銜」、第二行「年資・會員編號・中心」；獎章在最右邊。
 * 要改外觀只改這個檔案。有傳 onPress 才可點（點名字那一塊：開啟資料編輯）。
 * editAvatar（本人的資訊卡：首頁、「我」、至尊模式頁）：點頭像＝更換大頭照（拍照／相簿＋裁切）；還沒在行動大學換過的人，頭像右下角有相機小圖示，換過一次就不再顯示（功能照常、可無限次更換）。
 */
export function MemberHeader({ member, onPress, scale = 1, stacked = false, editAvatar = false }: { member: Member; onPress?: () => void; scale?: number; /** 姓名一列、獎銜＋獎章一列（至尊模式頁，杜杜龍 2026-11-24）。 */ stacked?: boolean; /** 本人：點頭像可更換大頭照。 */ editAvatar?: boolean }) {
  const { c, scheme } = useTheme();
  // 換了新大頭照（網址變了）要重新嘗試載入，所以「載入失敗」記的是哪一個網址。
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = !!member.avatarUrl && failedUrl === member.avatarUrl;
  const setFailed = () => setFailedUrl(member.avatarUrl ?? null);
  const [sheet, setSheet] = useState(false);
  const av = Math.round(AVATAR * scale * (stacked ? 1.5 : 1)); // 至尊模式頁的頭像與獎章放大 1.5 倍（杜杜龍 2026-11-24）
  const fs = (n: number) => Math.round(n * scale);
  const canEdit = editAvatar && !member.demo;
  const info = memberInfoLine(member);
  const cam = Math.max(20, Math.round(av * 0.36));
  const face =
    member.avatarUrl && !failed ? (
      <Image source={{ uri: member.avatarUrl }} onError={setFailed} style={[styles.avatar, { width: av, height: av, borderRadius: av / 2, backgroundColor: c.surfaceMuted }]} accessibilityIgnoresInvertColors />
    ) : (
      <View style={[styles.avatar, { width: av, height: av, borderRadius: av / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
        <AppText variant="title" style={{ color: c.accentText, fontSize: fs(stacked ? 28 : 22), lineHeight: fs(stacked ? 36 : 30) }}>
          {member.name.trim().slice(0, 1) || "?"}
        </AppText>
      </View>
    );
  const avatar = canEdit ? (
    <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel="更換大頭照" hitSlop={6} style={{ width: av, height: av }}>
      {face}
      {!member.avatarChanged ? (
        <View style={[styles.cam, { width: cam, height: cam, borderRadius: cam / 2, backgroundColor: c.accent, borderColor: c.surface }]}>
          <Icon name="camera" size={Math.round(cam * 0.58)} color="#fff" />
        </View>
      ) : null}
    </Pressable>
  ) : (
    face
  );
  const rankTag = member.rankLabel ? (
    <View style={[styles.rank, { paddingHorizontal: fs(8), paddingVertical: fs(2) }, scheme === "dark" && { borderColor: "#6b5424", backgroundColor: "#3a2e17" }]}>
      <AppText variant="callout" numberOfLines={1} style={{ color: scheme === "dark" ? "#f0a050" : "#cc6c0c", fontWeight: "700", fontSize: fs(14), lineHeight: fs(20) }}>
        {member.rankLabel}
      </AppText>
    </View>
  ) : null;
  const infoText = info ? (
    <AppText variant="caption" tone="muted" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontSize: fs(stacked ? 15 : 13), lineHeight: fs(stacked ? 21 : 18), textAlign: stacked ? "center" : "left" }}>
      {info}
    </AppText>
  ) : null;
  const avatarSheet = sheet ? <AvatarSheet onClose={() => setSheet(false)} /> : null;
  const label = `${member.name}${member.rankLabel ? `，${member.rankLabel}` : ""}${info ? `，${info}` : ""}`;
  if (stacked) {
    // 有獎章時（杜杜龍 2026-11-24）：姓名字體縮小一點，獎章放在右邊、高度與頭像一樣大。
    const hasBadge = !!member.rankBadge;
    return (
      <View style={styles.stack}>
        {avatar}
        <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={label} style={styles.stackText}>
          <AppText variant="title" numberOfLines={2} style={{ fontSize: fs(hasBadge ? 17 : 20), lineHeight: fs(hasBadge ? 24 : 28), textAlign: "center" }}>
            {member.name}
          </AppText>
          {rankTag ? <View style={styles.stackRank}>{rankTag}</View> : null}
          {infoText}
        </Pressable>
        {hasBadge ? (
          // 獎章放大用 transform（不佔版面），列高只等於頭像高度，上下不留大片空白（杜杜龍 2026-11-24）。
          <View style={{ width: Math.round(BADGE_W * BADGE_STACK_SCALE), height: av, alignItems: "center", justifyContent: "center" }}>
            <View style={{ transform: [{ scale: BADGE_STACK_SCALE }] }}>
              <RankBadge url={member.rankBadge!} label={member.rankLabel} art={member.rankBadgeArt} layoutHeight={BADGE_SIZE} />
            </View>
          </View>
        ) : null}
        {avatarSheet}
      </View>
    );
  }
  return (
    <View style={styles.who}>
      {avatar}
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={onPress ? `${label}，完善與編輯會員基本資料` : label} style={styles.textCol}>
        <View style={styles.nameRow}>
          <AppText variant="title" numberOfLines={1} style={{ flexShrink: 1, fontWeight: "700", fontSize: fs(20), lineHeight: fs(28) }}>
            {member.name}
          </AppText>
          {rankTag}
        </View>
        {infoText}
      </Pressable>
      {/* 獎章放在最右邊（杜杜龍 2026-12-07 預覽圖） */}
      {member.rankBadge ? (
        <View style={{ transform: [{ scale }] }}>
          <RankBadge url={member.rankBadge} label={member.rankLabel} art={member.rankBadgeArt} layoutHeight={AVATAR} />
        </View>
      ) : null}
      {avatarSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 64, width: "100%", maxWidth: 560 },
  textCol: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2, justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minWidth: 0 },
  rank: { borderWidth: 1, borderColor: "#e6c48c", backgroundColor: "#fdf0e3", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2, flexShrink: 0 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 },
  cam: { position: "absolute", right: -2, bottom: -2, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stack: { flexDirection: "row", alignItems: "center", gap: space.md },
  stackText: { flex: 1, minWidth: 0, gap: space.xs, alignItems: "center" },
  stackRank: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs, flexWrap: "wrap" },
});
