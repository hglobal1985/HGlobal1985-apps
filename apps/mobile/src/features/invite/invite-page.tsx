import type { ElementType } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { QrCode } from "@/features/invite-button";
import { INVITE_GATE_TEXT, useMemberNumberGate } from "@/features/my-lists/member-number-gate";
import { breakAtSlash, shareLink, URL_WRAP_STYLE } from "@/lib/share";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, ErrorView, Icon, LoadingView, Screen, shareIconName } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/** GET /me/invites 的回應（launch core/invite.ts 的 inviteStats＋專屬連結）。 */
type InviteData = {
  code: string | null;
  amway: boolean;
  needNumber: boolean;
  url: string | null;
  clicks: number;
  clicks30: number;
  devices: number;
  joined: number;
  done: number;
  /** 被打開過的連結（逐連結統計，杜杜龍 2026-12-17）。 */
  links?: { path: string; title: string; clicks: number; amway: number; newcomer: number; non: number; guest: number; lastAt: string }[];
  /** 點擊明細：每一次點擊各一列（杜杜龍 2026-12-17）。 */
  recent?: { path: string; title: string; identity: string; at: string }[];
  people: { name: string; avatar: string; joinedAt: string; doneAt: string | null }[];
};

const day = (iso: string) => {
  const d = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
};
const dayTime = (iso: string) => {
  const d = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  const p = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const IDENTITY_LABEL: Record<string, string> = { amway: "事業經營者", newcomer: "會員消費者", non: "非安麗會員", guest: "訪客" };

/**
 * 「邀請註冊」頁內容（杜杜龍 2026-12-15）：
 * ① 最上面大大的「分享我的專屬註冊連結」按鈕（系統分享選單，可以傳到 LINE、Messenger…）＋網址＋複製＋QR Code。
 *    專屬連結固定不變：/join/邀請碼（國碼＋安麗會員編號）。用它註冊的人，基本資料自動帶入你的系統、中心、會後會小組白金、上手白金、上手鑽石。
 * ② 成果：點擊次數（最近 30 天）、打開過的裝置數、註冊人數、已填好基本資料人數。
 * ③ 名單：誰透過你的連結註冊、哪一天、有沒有填好基本資料。
 * 安麗會員還沒填會員編號：先填（寫回會員中心）才有連結；非安麗會員沒有專屬連結。
 */
export function InviteStatsBody({ inline }: { /** 嵌在「我」頁分隔線下方（杜杜龍 2026-12-17）：不再包一層整頁外框。 */ inline?: boolean } = {}) {
  const { c } = useTheme();
  const { data, error, reload } = useApi<InviteData>("/me/invites");
  const gate = useMemberNumberGate(() => reload(), INVITE_GATE_TEXT);
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;
  if (!data) return <LoadingView />;
  const url = data.url;
  const share = async () => {
    if (!url) return;
    const r = await shareLink("加入寰宇行動大學", url, ["邀請你加入寰宇行動大學", "用這個連結註冊，基本資料會自動幫你填好"], false);
    if (r === "copied") flashText("已複製連結");
  };
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard?.writeText(url);
      flashText("已複製連結");
    } catch {
      flashText("無法複製，請長按網址自行複製");
    }
  };
  const stat = (label: string, value: number, note?: string) => (
    <View style={[styles.stat, { backgroundColor: c.surface, borderColor: c.border }]} accessibilityLabel={`${label} ${value}`}>
      <AppText style={{ fontSize: 28, lineHeight: 34, fontWeight: "800", color: c.accentText }}>{value}</AppText>
      <AppText variant="callout" style={{ fontWeight: "700" }}>{label}</AppText>
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
    </View>
  );
  const Wrap: ElementType = inline ? View : Screen;
  const wrapProps = inline ? { style: { gap: space.lg } } : { wide: true, header: false };
  return (
    <Wrap {...wrapProps}>
      {gate.sheet}
      <Card>
        <View style={{ gap: space.md }}>
          <AppText variant="headline">我的專屬註冊連結</AppText>
          {url ? (
            <>
              <Button label="分享我的專屬註冊連結" icon={shareIconName()} onPress={() => void share()} fullWidth />
              <View style={{ alignItems: "center" }}>
                <QrCode value={url} size={200} />
              </View>
              <AppText selectable style={[{ textAlign: "center" }, URL_WRAP_STYLE]}>{breakAtSlash(url)}</AppText>
              <Button variant="secondary" label="複製網址" icon="copy-outline" onPress={() => void copy()} fullWidth />
              <AppText variant="caption" tone="muted">
                這個連結固定不變，可以印在海報上。朋友用它註冊時，「如何得知本App？」自動填好「朋友介紹：你的名字」，基本資料的系統、中心、會後會小組白金、上手鑽石、上手白金也會複製你當下最新的資料（朋友可以自己改）。中心沒有改的話，送出後直接通過、不用審核。作用和邀請面板勾選「讓對方與我綁定」相同。
              </AppText>
            </>
          ) : data.needNumber ? (
            <>
              <AppText tone="muted">先填你的安麗會員編號，才會有專屬註冊連結（邀請碼＝國碼＋會員編號）。</AppText>
              <Button label="填寫會員編號" icon="create-outline" onPress={() => void gate.check()} fullWidth />
            </>
          ) : (
            <AppText tone="muted">專屬註冊連結只提供給安麗事業經營者與安麗會員（要有安麗會員編號）。</AppText>
          )}
        </View>
      </Card>
      <View style={{ gap: space.sm }}>
        <AppText variant="headline">邀請成果</AppText>
        <AppText variant="caption" tone="muted">包含你有史以來所有帶個人邀請碼的網址：專屬註冊連結，以及勾了「讓對方與我綁定」分享出去的每一個連結，全部合併計算。</AppText>
        <View style={styles.grid}>
          {stat("點擊次數", data.clicks, `最近 30 天 ${data.clicks30} 次`)}
          {stat("註冊人數", data.joined)}
          {stat("填好基本資料", data.done)}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <AppText variant="headline">被打開過的連結（{(data.links ?? []).length} 個）</AppText>
        {(data.links ?? []).length ? (
          (data.links ?? []).map((l) => {
            const name = l.path.startsWith("/join/") ? "專屬註冊連結" : l.title || l.path || "較早的紀錄（當時沒有記下是哪個連結）";
            const cell = (label: string, n: number) => (
              <View style={{ flex: 1, alignItems: "center" }}>
                <AppText style={{ fontWeight: "800", color: c.accent }}>{n}</AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1}>{label}</AppText>
              </View>
            );
            return (
              <View key={l.path || "old"} style={[styles.link, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Pressable accessibilityRole="link" accessibilityLabel={`打開：${name}`} disabled={!l.path} onPress={() => router.push(l.path as never)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.sm }}>
                  <AppText numberOfLines={2} style={{ flex: 1, fontWeight: "700", color: l.path ? c.accent : c.textMuted }}>{name}</AppText>
                  {l.path ? <Icon name="chevron-forward" size={18} color={c.accent} /> : null}
                </Pressable>
                <View style={{ flexDirection: "row" }}>
                  {cell("總點擊", l.clicks)}
                  {cell("事業經營者", l.amway)}
                  {cell("會員消費者", l.newcomer)}
                  {cell("非安麗會員", l.non)}
                  {cell("訪客", l.guest)}
                </View>
                <AppText variant="caption" tone="muted">最近一次：{day(l.lastAt)}</AppText>
              </View>
            );
          })
        ) : (
          <AppText tone="muted">還沒有人打開過你帶邀請碼的連結。</AppText>
        )}
        <AppText variant="caption" tone="muted">點標題可以直接打開那一頁。「訪客」＝還沒登入、分不出身份的人；自己點自己的連結不算。</AppText>
      </View>
      <View style={{ gap: space.sm }}>
        <AppText variant="headline">點擊明細（最近 {(data.recent ?? []).length} 筆）</AppText>
        {(data.recent ?? []).length ? (
          <View style={[styles.link, { backgroundColor: c.surface, borderColor: c.border, gap: 0 }]}>
            <View style={{ flexDirection: "row", gap: space.sm, paddingBottom: space.xs, borderBottomWidth: 1, borderColor: c.border }}>
              <AppText variant="caption" tone="muted" style={{ width: 78 }}>時間</AppText>
              <AppText variant="caption" tone="muted" style={{ flex: 1 }}>標題</AppText>
              <AppText variant="caption" tone="muted" style={{ width: 70, textAlign: "right" }}>身份</AppText>
            </View>
            {(data.recent ?? []).map((r, i) => {
              const name = r.path.startsWith("/join/") ? "專屬註冊連結" : r.title || r.path || "較早的紀錄";
              return (
                <Pressable key={i} accessibilityRole="link" accessibilityLabel={`打開：${name}`} disabled={!r.path} onPress={() => router.push(r.path as never)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.sm, borderTopWidth: i ? 1 : 0, borderColor: c.border }}>
                  <AppText variant="caption" tone="muted" style={{ width: 78 }}>{dayTime(r.at)}</AppText>
                  <AppText numberOfLines={2} style={{ flex: 1, color: r.path ? c.accent : c.textMuted }}>{name}</AppText>
                  <AppText variant="caption" tone="muted" style={{ width: 70, textAlign: "right" }}>{IDENTITY_LABEL[r.identity] ?? "訪客"}</AppText>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <AppText tone="muted">還沒有點擊紀錄。</AppText>
        )}
      </View>
      <View style={{ gap: space.sm }}>
        <AppText variant="headline">註冊名單（{data.people.length} 位）</AppText>
        {data.people.length ? (
          data.people.map((p, i) => (
            <View key={`${p.name}-${i}`} style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}>
              {p.avatar ? <Image source={{ uri: p.avatar }} style={styles.av} accessibilityIgnoresInvertColors /> : (
                <View style={[styles.av, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
                  <AppText style={{ color: c.accentText, fontWeight: "800" }}>{p.name.slice(0, 1)}</AppText>
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText numberOfLines={1} style={{ fontWeight: "700" }}>{p.name}</AppText>
                <AppText variant="caption" tone="muted">{day(p.joinedAt)} 註冊</AppText>
              </View>
              <View style={[styles.tag, { backgroundColor: p.doneAt ? c.accentSoft : c.warningSoft }]}>
                <Icon name={p.doneAt ? "checkmark-circle" : "time-outline"} size={14} color={p.doneAt ? c.accentText : c.warning} />
                <AppText variant="caption" style={{ fontWeight: "700", color: p.doneAt ? c.accentText : c.warning }}>{p.doneAt ? "已填好資料" : "資料未填完"}</AppText>
              </View>
            </View>
          ))
        ) : (
          <AppText tone="muted">還沒有人透過你的連結註冊。按上面的按鈕分享給朋友吧！</AppText>
        )}
      </View>
    </Wrap>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  stat: { flexGrow: 1, flexBasis: "45%", minWidth: 140, borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 2 },
  link: { borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md, gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md },
  av: { width: 40, height: 40, borderRadius: 20 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
});
