import { MemberAvatar } from "@/features/avatar/member-avatar";
import { ChannelBlock } from "@/features/people/person-card";
import { useState, type ReactNode } from "react";
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { LOCKER_NAME, resolveUrl, type AssistMemberDetail, type MemberDevice, type MemberInfoRow } from "@/api/client";
import { centerTitle, dateTime } from "@/features/format";
import { StaticRankBadge } from "@/features/rank-badge";
import { isSuperAdmin } from "@/lib/roles";
import { afterSheetClose } from "@/lib/sheet-back";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, NoticeBox } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";

/** 會員基本資料（畫面已經有的就傳進來，省一次讀取；全部可省略）。 */
export type MemberInfo = MemberInfoRow;

type PersonLite = {
  avatar: string | null;
  rank: { rankLabel: string; rankBadge: string | null; rankBadgeArt?: MemberInfoRow["rankBadgeArt"] } | null;
  title?: string;
  lockerPath?: string | null;
  card?: { joinDate: string | null; center: string | null; system?: string | null } | null;
  sharer: { lessons: unknown[] } | null;
  learner: { learning: unknown[]; completed: unknown[]; comments: unknown[] } | null;
};

const pick = (...v: (string | null | undefined)[]) => v.find((x) => !!x && !!x.trim()) ?? "";
const list = (...v: (string[] | null | undefined)[]) => v.find((x) => !!x?.length) ?? [];

/**
 * 會員資訊面板（共用模組，杜杜龍 2026-12-19）：後台／管理員查得到會員的地方，點會員頭像（或那一列）第一個畫面一律是這個。
 * 內容：頭像、名字、獎銜＋獎章、加好友／訂閱（ChannelBlock）、學習中／已完成／上台／留言總數、會員基本資料、個人頁／檔案庫、關閉。
 * 全站共用的會員資料面板；要改長相只改這個檔案。
 * 基本資料：畫面有就用傳進來的（info）；沒有就向中央即時讀（/assist/member，只在記憶體、不保存）；讀不到（沒權限）就用「認識他」的資料卡補中心、系統、加入年份。
 * actions：各管理頁自己的動作按鈕（例如「修改職務」「協助修改資料」），放在個人頁／檔案庫上面。
 */
export function MemberSheet({ sub, name, avatarUrl, info, fetchInfo, actions, onClose }: {
  sub: string;
  name: string;
  avatarUrl?: string | null;
  info?: MemberInfo;
  /** 有傳 info 還是要向中央讀完整資料（info 只補充幾個欄位時用）。 */
  fetchInfo?: boolean;
  actions?: ReactNode;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const winH = useWindowDimensions().height;
  const q = encodeURIComponent(sub);
  const { data, error } = useApi<PersonLite>(`/people?sub=${q}`);
  // 沒權限讀中央資料時不顯示錯誤（改用「認識他」的資料補）。
  const full = useApi<AssistMemberDetail>(!info || fetchInfo ? `/assist/member/${q}` : null).data;
  const avatar = pick(data?.avatar, avatarUrl, full?.avatarUrl);
  const rankLabel = pick(data?.rank?.rankLabel, info?.rankLabel, full?.rankLabel);
  const badge = data?.rank?.rankBadge ? { url: data.rank.rankBadge, art: data.rank.rankBadgeArt } : info?.rankBadge ? { url: info.rankBadge, art: info.rankBadgeArt } : null;
  const joinDate = pick(info?.joinDate, full?.joinDate, data?.card?.joinDate);
  const center = pick(info?.center, full?.center, data?.card?.center);
  const rows: [string, string][] = ([
    ["中心", center ? centerTitle(center) : ""],
    ["系統", pick(info?.system, full?.system, data?.card?.system)],
    ["上手白金", pick(info?.uplinePlatinum, full?.uplinePlatinum)],
    ["上手鑽石", pick(info?.uplineDiamond, full?.uplineDiamond)],
    ["會後會小組", pick(info?.afterMeetingGroup, full?.afterMeetingGroup)],
    ["加入", joinDate ? joinDate.slice(0, 4) + " 年" : ""],
    ["職稱", list(info?.jobTitle, full?.jobTitle, data?.title ? [data.title] : null).join("、")],
    ["職務", list(info?.roles, full?.roles).join("、")],
  ] as [string, string][]).filter((x) => x[1]);
  // 使用裝置（杜杜龍 2026-12-22：排除程式問題用）：只有超級管理員看得到。
  const { member: me } = useSession();
  const isSuper = isSuperAdmin(me);
  const devices = useApi<MemberDevice[]>(isSuper ? `/admin/member-devices?sub=${q}` : null).data;
  const go = (path: string) => {
    onClose();
    afterSheetClose(() => router.push(path as never));
  };
  const n = (v: unknown[] | undefined) => v?.length ?? (data ? 0 : undefined);
  const stat = (label: string, v: number | undefined) => (
    <View style={[styles.stat, { borderColor: c.border }]}>
      <AppText variant="headline" style={{ fontWeight: "800" }}>{v ?? "…"}</AppText>
      <AppText variant="caption" tone="muted">{label}</AppText>
    </View>
  );
  return (
    <BottomSheet onClose={onClose}>
      {/* 整個內容可以捲動、只有「關閉」固定在最下面（杜杜龍 2026-12-19：至尊模式字大時面板太長，看不到完整內容）。 */}
      <ScrollView style={{ maxHeight: Math.round(winH * 0.78), flexGrow: 0 }} contentContainerStyle={{ gap: space.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <Face sub={sub} uri={avatar} size={64} name={name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="headline" numberOfLines={1}>{name || "會員"}</AppText>
          <AppText variant="callout" numberOfLines={1} style={{ color: c.accentText, fontWeight: "700" }}>{rankLabel || "（未填獎銜）"}</AppText>
        </View>
        {badge ? <StaticRankBadge url={badge.url} art={badge.art} label={rankLabel} /> : null}
      </View>
      {/* 加好友＋訂閱＋訂閱數：全站共用同一份（杜杜龍 2026-12-18）。 */}
      <ChannelBlock sub={sub} onLeave={onClose} />
      <View>
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            {stat("學習中", n(data?.learner?.learning))}
            {stat("已完成", n(data?.learner?.completed))}
            {stat("上台", n(data?.sharer?.lessons))}
            {stat("留言", n(data?.learner?.comments))}
          </View>
          {error && !data ? <NoticeBox tone="warning" text={error} /> : null}
          {rows.length ? (
            <View style={[styles.infoBox, { borderColor: c.border }]}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>會員基本資料</AppText>
              {rows.map(([k, v]) => (
                <View key={k} style={{ flexDirection: "row", gap: space.sm }}>
                  <AppText tone="muted" style={{ width: 92 }}>{k}</AppText>
                  <AppText style={{ flex: 1 }}>{v}</AppText>
                </View>
              ))}
            </View>
          ) : null}
          {isSuper && devices ? (
            <View style={[styles.infoBox, { borderColor: c.border }]}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>使用裝置</AppText>
              {devices.length ? null : <AppText tone="muted">還沒有紀錄。他下次打開 App 時會自動記下。</AppText>}
              {devices.map((d) => (
                <View key={d.firstAt + d.model + d.browser} style={{ gap: 2, paddingTop: 4 }}>
                  <AppText style={{ fontWeight: "700" }}>{d.model}</AppText>
                  <AppText>{d.os}・{d.browser}{d.standalone && !d.browser.startsWith("主畫面") ? "（主畫面 App）" : ""}</AppText>
                  <AppText variant="caption" tone="muted">螢幕 {d.screen}・可用範圍 {d.viewport.replace("x", "×")}</AppText>
                  <AppText variant="caption" tone="muted">第一次 {dateTime(d.firstAt)}・最近 {dateTime(d.lastAt)}{d.app ? `・程式版本 ${d.app}` : ""}</AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
      {actions}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button label="個人頁" icon="person-outline" onPress={() => go(`/people?sub=${q}`)} fullWidth />
        </View>
        {/* 沒有儲存櫃的人：按鈕保持顯示、灰色（不能用的功能不隱藏）。 */}
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="檔案庫" icon="file-tray-full-outline" disabled={!data?.lockerPath} onPress={() => go(`/${data!.lockerPath}`)} fullWidth />
        </View>
      </View>
      <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>上台記錄、留言與學習清單在「個人頁」；檔案庫＝他的{LOCKER_NAME}{data && !data.lockerPath ? "（他還沒有儲存櫃）" : ""}。</AppText>
      </ScrollView>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

function Face({ sub, uri, size, name }: { sub: string; uri: string; size: number; name: string }) {
  const { c } = useTheme();
  const [bad, setBad] = useState(false);
  const fallback =
    uri && !bad ? (
      <Image source={{ uri: resolveUrl(uri) }} onError={() => setBad(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors />
    ) : (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <AppText variant="headline" style={{ color: c.accentText }}>{name.trim().slice(0, 1) || "?"}</AppText>
      </View>
    );
  return <MemberAvatar sub={sub} size={size} name={name} fallback={fallback} />;
}

/**
 * 點了打開會員資訊面板的頭像（管理頁清單用）：包住任何頭像元件，點頭像＝MemberSheet，不會觸發外層那一列的點擊。
 * sub 是空的（沒綁定會員）時不能點，照原樣顯示。
 */
export function MemberFaceButton({ sub, name, avatarUrl, info, actions, children }: { sub: string | null | undefined; name: string; avatarUrl?: string | null; info?: MemberInfo; actions?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!sub) return <>{children}</>;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`看 ${name || "這位會員"} 的會員資料`} onPress={() => setOpen(true)} hitSlop={4}>
        {children}
      </Pressable>
      {open ? <MemberSheet sub={sub} name={name} avatarUrl={avatarUrl} info={info} actions={actions} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm, alignItems: "center", gap: 2 },
  infoBox: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 6 },
});
