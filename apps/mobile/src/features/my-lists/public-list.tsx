import { usePathname } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useEffect, useState, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { api, type Member } from "@/api/client";
import { PageHeader } from "@/features/page-header";
import { trackFeature } from "@/lib/feature-track";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, LoadingView, Screen } from "@/ui";
import { ListPageBody, type ListPageCover } from "./list-page";
import { flashText } from "@/ui/flash-notice";
import type { ListItem } from "./item-row";
import { clickSource, visitorId } from "./links";

type Pub = { /** 清單主人的職稱（資訊卡完整列出）。 */ jobTitle?: string; /** 清單主人是寰宇創辦人。 */ founder?: boolean; /** 頭像資訊卡第二行（系統＋中心・年資；只給登入的會員）。 */ card?: { joinDate: string | null; memberNo: string | null; center: string | null; system?: string | null } | null; sharer: { rankLabel: string; rankBadge: string | null; rankBadgeArt: { width: number; height: number; top: number; bottom: number } | null } | null; sharerError?: string; title: string; /** 副標題與「顯示個人資訊卡」（杜杜龍 2026-12-09）。 */ subtitle?: string; showCard?: boolean; ownerSub: string; ownerName: string; ownerAvatar: string | null; number: string; slug: string; count: number; clicks: number; items: ListItem[] } & Partial<ListPageCover>;

/**
 * 別人分享的清單（/會員編號/網址名稱，所有清單都公開，訪客也能看；杜杜龍 2026-11-21）。
 * 頁面本體和清單主人自己的頁面共用 `ListPageBody`（杜杜龍 2026-12-09：主人看到的＝訪客看到的）：
 * 最上面是分享者個人資訊卡（主人可關掉；和「我」頁同一個 MemberHeader）、清單封面、標題＋副標題、內容列。
 * 每次進入點擊 +1（自己看不算）；登入的人可以「複製到我的最愛」（低調的小文字鈕）；不放「尚未登入」提示鈕（杜杜龍 2026-11-21）。
 */
export function PublicListScreen({ number, slug, notFound }: { number: string; slug: string; notFound?: ReactNode }) {
  const { c } = useTheme();
  const { member, ready } = useSession();
  const path = usePathname();
  const [data, setData] = useState<Pub | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    api<Pub>("POST", `/my-lists/view/${number}/${slug}`, { vid: visitorId(), ...clickSource() })
      .then((r) => alive && setData(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [number, slug, ready]);
  // 找不到清單時，交給呼叫端改查別的（課程網址的縮寫含數字時會先被當成會員清單；杜杜龍 2026-12-04 回報新增區塊後跳「找不到這份清單」）。
  if (error && !data && notFound && /找不到|not_found|404/.test(error)) return <>{notFound}</>;
  if (error && !data) return <Screen header={false}>{/找不到|not_found|404/.test(error) ? <EmptyState icon="list-outline" title="找不到這份清單" /> : <ErrorView message={error} onRetry={() => setError(null)} />}</Screen>;
  if (!data) return <Screen header={false}><LoadingView /></Screen>;
  const mine = member?.sub === data.ownerSub;
  const copy = async () => {
    if (!member) {
      openTab({ pathname: "/me", params: { next: Platform.OS === "web" && typeof window !== "undefined" ? window.location.pathname : path } });
      return;
    }
    setBusy(true);
    try {
      await api("POST", `/my-lists/view/${number}/${slug}/copy`);
      trackFeature("list_copy");
      flashText("已複製到我的最愛");
      openTab({ pathname: "/learning", params: { tab: "lists" } } as never);
    } catch (e) {
      flashText(e instanceof Error ? e.message : "複製失敗");
    } finally {
      setBusy(false);
    }
  };
  const sharer = { sub: data.ownerSub, name: data.ownerName || "會員", role: "student", demo: false, rank: null, avatarUrl: data.ownerAvatar, rankLabel: data.sharer?.rankLabel ?? null, rankBadge: data.sharer?.rankBadge ?? null, rankBadgeArt: data.sharer?.rankBadgeArt ?? null, joinDate: data.card?.joinDate ?? null, memberNo: data.card?.memberNo ?? null, center: data.card?.center ?? null, system: data.card?.system ?? null } as unknown as Member;
  return (
    <>
      <PageHeader title={data.title} path={`/${data.number}/${data.slug}`} backTo="/courses" />
      <Screen header={false}>
        <ListPageBody
          member={data.showCard === false ? null : sharer}
          jobTitle={data.jobTitle ?? ""}
          founder={!!data.founder}
          cover={{ coverMode: data.coverMode ?? "text", coverUrl: data.coverUrl ?? null, coverBgUrl: data.coverBgUrl ?? null, coverColor: data.coverColor ?? null, coverText: data.coverText ?? data.title }}
          title={data.title}
          subtitle={data.subtitle ?? ""}
          items={data.items}
          onOpenItem={(x) => void api("POST", `/my-lists/view/${number}/${slug}/item/${x.id}/hit`).catch(() => undefined)}
          top={
            data.sharerError ? (
              <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
                （只有你看得到）獎銜查不到：{data.sharerError}
              </AppText>
            ) : null
          }
        />
        {!mine ? (
          <Pressable accessibilityRole="button" accessibilityLabel="複製到我的最愛" onPress={() => void copy()} disabled={busy} hitSlop={8} style={styles.copy}>
            <Ionicons name="copy-outline" size={16} color={c.textMuted} />
            <AppText variant="callout" tone="muted" style={{ fontWeight: "600" }}>
              {busy ? "複製中…" : "複製到我的最愛"}
            </AppText>
          </Pressable>
        ) : null}
        <View style={{ height: space.lg }} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  copy: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: space.md },
});
