import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import type { PersonCard } from "@/api/client";
import { centerTitle } from "@/features/format";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { AppText, EmptyState, ErrorView, GuestGate, LoadingView } from "@/ui";
import { styles } from "./chapter-list";
import { ListPager, usePaged } from "./list-pager";

/**
 * 課程頁「人物」（杜杜龍 2026-12-07）：所有分享者——人物封面照、姓名、獎銜、職稱、中心、教材數量；教材多的排前面。
 * **版面和「列表」一致（杜杜龍 2026-12-07）**：一人一列、同一份窄列樣式（chapter-list 的 styles）、一頁 20 位、同一個分頁（list-pager）；
 * 左邊人物封面照（圓形，高度和列表縮圖一樣），右邊第一行姓名（粗體）、第二行獎銜・職稱、第三行中心＋教材數量。
 * 點一列前往「認識他」個人頁（/people?name=，已綁定會員會自動顯示會員資料）。需登入。
 * 搜尋照全站規則：按搜尋一律切到「單元」搜尋，關掉搜尋再回到「人物」。
 */
export function PeopleGrid() {
  const { member } = useSession();
  const list = useApi<{ people: PersonCard[] }>(member ? "/people/list" : null);
  if (!member) return <GuestGate icon="people-outline" body="登入後可以認識所有分享者。" />;
  if (list.error && !list.data) return <ErrorView message={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingView />;
  if (!list.data.people.length) return <EmptyState icon="people-outline" title="還沒有分享者" />;
  return <PeopleRows people={list.data.people} />;
}

function PeopleRows({ people }: { people: PersonCard[] }) {
  const { c } = useTheme();
  const pg = usePaged(people, "people-list-top", (p) => p.key);
  return (
    <View>
      <View nativeID="people-list-top" />
      {pg.shown.map((p) => {
        const who = [p.rankName, p.title].filter(Boolean).join("・");
        const center = p.center ? centerTitle(p.center) : "";
        return (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}${who ? `，${who}` : ""}${center ? `，${center}` : ""}，教材 ${p.lessons} 堂，點一下認識他`}
            onPress={() => router.push(`/people?name=${encodeURIComponent(p.name)}`)}
            style={({ pressed }) => [styles.row, { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <PersonAvatar url={p.photoUrl} size={54} name={p.name} />
            <View style={styles.mid}>
              <AppText variant="callout" style={{ fontWeight: "800" }} numberOfLines={1}>
                {p.name}
              </AppText>
              {who ? (
                <AppText variant="caption" numberOfLines={2} style={{ color: c.accentText, fontWeight: "700" }}>
                  {who}
                </AppText>
              ) : null}
              <View style={styles.meta}>
                <AppText variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {center}
                </AppText>
                <View style={[styles.chip, { backgroundColor: c.accentSoft, marginTop: 0 }]}>
                  <Ionicons name="albums-outline" size={13} color={c.accentText} />
                  <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{`${p.lessons} 堂・${p.courses} 門課`}</AppText>
                </View>
              </View>
            </View>
          </Pressable>
        );
      })}
      <ListPager {...pg} />
    </View>
  );
}
