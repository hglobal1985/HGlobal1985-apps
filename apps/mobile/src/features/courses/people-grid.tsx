import { personKey, splitTitles, useRotating } from "@/lib/rotate";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PersonCard } from "@/api/client";
import { centerTitle } from "@/features/format";
import { seniorityYears } from "@/features/member-header";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { StaticRankBadge } from "@/features/rank-badge";
import { shortRank } from "@/features/rank-short";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { AppText, EmptyState, ErrorView, GuestGate, LoadingView } from "@/ui";
import { infoPickMatch } from "./category-sheet";
import { styles } from "./chapter-list";
import { ListPager, usePaged } from "./list-pager";
import { soundsHit, useQuerySound } from "@/features/sharers/name-sound";

/**
 * 課程頁「人物」（杜杜龍 2026-12-07）：所有分享者——人物封面照（一人多張時每次洗牌隨機挑一張開始、之後自動輪播，杜杜龍 2026-12-08）、姓名、獎銜、職稱、中心、年資、教材堂數。
 * **順序隨機**：每次點「人物」（包含已在人物時原地再點一次，和「列表」同一規則）或重新進入都重新洗牌（杜杜龍 2026-12-07，不再教材多的排前面）。
 * **版面和「列表」一致（杜杜龍 2026-12-07）**：一人一列、同一份窄列樣式（chapter-list 的 styles，列與列相黏、細線分隔，杜杜龍 2026-12-08）、一頁 20 位、同一個分頁（list-pager）；
 * 左邊人物封面照（圓形，高度和列表縮圖一樣）；右邊第一行「名字 獎銜」、第二行「職稱 中心 年資」，右側靠右放獎銜的獎章圖（靜態、不要動畫；中央沒有獎章就不放），不顯示堂數（杜杜龍 2026-12-08 移除「N 堂」標籤）。
 * 點一列前往「認識他」個人頁（/people?name=，已綁定會員會自動顯示會員資料）。需登入。
 * 搜尋（杜杜龍 2026-12-10，取代「按搜尋切到單元」）：在「人物」按搜尋就留在人物，只比對列表用到的欄位——名字、暱稱、職稱、中心、獎銜（不分大小寫、忽略空白）。
 * 篩選（杜杜龍 2026-12-11）：在人物頁用分類面板（分類／獎銜／品牌／職稱）篩選，結果留在人物頁：分類、品牌＝在符合的課程上過台的人；獎銜、職稱＝這個人自己的。
 * 人名同音／錯字（杜杜龍 2026-12-10）：另外用讀音比對名字與暱稱，同音字、近音（ㄓㄗ、ㄣㄥ不分）、3 個字以上打錯 1 個字也找得到，排在完全符合的後面。
 */
/** 人物頁的篩選（杜杜龍 2026-12-11）：names＝在符合分類／品牌的課程上過台的人（獎銜／職稱時＝教材上標了這個獎銜／職稱的分享者）；rank／title＝這個人自己的獎銜、職稱（兩者有一個符合就列出）。 */
export type PeopleFilter = { names?: Set<string>; loading?: boolean; /** 獎銜／職稱篩選值（可複選，category-sheet 的 infoPickMatch）。 */ picks?: string[] };
const passFilter = (p: PersonCard, f: PeopleFilter | null | undefined) => !f || !!f.names?.has(personKey(p.name)) || (f.picks?.length ? infoPickMatch(p, f.picks) : false);

export function PeopleGrid({ seed = 0, query = "", filter }: { seed?: number; query?: string; filter?: PeopleFilter | null }) {
  const { member } = useSession();
  const list = useApi<{ people: PersonCard[] }>(member ? "/people/list" : null);
  // 人名同音／錯字（杜杜龍 2026-12-10：打「洪引淳」也要找到「洪穎淳」）：共用 features/sharers/name-sound.ts。
  const qSyl = useQuerySound(query, !!member);
  if (!member) return <GuestGate icon="people-outline" body="登入後可以認識所有分享者。" />;
  if (list.error && !list.data) return <ErrorView message={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingView />;
  if (!list.data.people.length) return <EmptyState icon="people-outline" title="還沒有分享者" />;
  if (filter?.loading) return <LoadingView />;
  const pool = list.data.people.filter((p) => passFilter(p, filter));
  if (!pool.length) return <EmptyState icon="people-outline" title="沒有符合篩選的人物" body="換一個分類、品牌、獎銜或職稱試試。" />;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  // 自動隨機列表只列寰宇系統的上台者（杜杜龍 2026-12-13）；有打字搜尋或用分類面板篩選時照舊全部都找得到。
  // 讀不到任何人的系統資料（會員中心暫時沒回應）時不擋，照舊全部列出，避免清單變空。
  const browse = !words.length && !filter;
  const anySystem = pool.some((p) => p.system);
  const base = browse && anySystem ? pool.filter((p) => p.founder || isHglobalSystem(p.system)) : pool;
  const hay = (p: PersonCard) => [p.name, p.legal ?? "", p.nick ?? "", p.title, p.center, p.center ? centerTitle(p.center) : "", p.rankName, p.system ?? ""].join(" ").toLowerCase();
  const exact = words.length ? pool.filter((p) => words.every((w) => hay(p).includes(w))) : base;
  const near = words.length && qSyl.length ? pool.filter((p) => !exact.includes(p) && soundsHit(p.sounds, qSyl)) : [];
  const shown = [...exact, ...near];
  if (!shown.length) return <EmptyState icon="people-outline" title="找不到符合的人物" body="可以搜尋名字、職稱、中心、獎銜。" />;
  return <PeopleRows key={(words.length ? "q" : "all") + (filter ? `|${(filter.picks ?? []).join(",")}|${filter.names?.size ?? ""}` : "")} people={shown} seed={seed} />;
}

/** 寰宇系統的人（教育系統文字含「寰宇」）。 */
const isHglobalSystem = (s: string | undefined) => !!s && s.includes("寰宇");

/** 人物清單字級（杜杜龍 2026-12-12「人物列表的字體全部再放大」）：名字＋獎銜 19、中心年資與職稱 16（原本 14／12）；至尊模式與手機字體放大照樣疊加（global-scale）。 */
// 行高緊密（杜杜龍 2026-12-12「講師同列的行高要緊密」）：名字、中心、職稱三行貼近，行與行之間不留空隙。
const BIG = { name: { fontSize: 19, lineHeight: 23 }, sub: { fontSize: 16, lineHeight: 19 } } as const;

/** 洗牌（每次進入「人物」重新排一次）。 */
function shuffledRaw<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
/**
 * 寰宇創辦人一定在第一個畫面（杜杜龍 2026-12-13）：每次洗牌後，把創辦人（PersonCard.founder，目前是王儷凱）
 * 移到前 FIRST_SCREEN 位裡的隨機位置——手機一個畫面約看得到 7 位，所以不用往下滑就看得到，但位置每次不一樣。
 */
const FIRST_SCREEN = 6;
function shuffledWithFounder(keys: string[], founders: Set<string>): string[] {
  const a = shuffledRaw(keys);
  for (const f of founders) {
    const i = a.indexOf(f);
    if (i < 0) continue;
    a.splice(i, 1);
    a.splice(Math.floor(Math.random() * Math.min(FIRST_SCREEN, a.length + 1)), 0, f);
  }
  return a;
}

function PeopleRows({ people: raw, seed }: { people: PersonCard[]; seed: number }) {
  const { c } = useTheme();
  // 每次點「人物」（畫面重新掛上）或回到課程頁（重新取得焦點）都重新洗牌；同一次瀏覽中換頁、重新讀取資料不會一直跳動。
  const founders = useMemo(() => new Set(raw.filter((p) => p.founder).map((p) => p.key)), [raw]);
  const shuffled = (ks: string[]) => shuffledWithFounder(ks, founders);
  const [order, setOrder] = useState(() => shuffled(raw.map((p) => p.key)));
  const keys = raw.map((p) => p.key).join("|");
  useFocusEffect(useCallback(() => setOrder(shuffled(keys.split("|"))), [])); // eslint-disable-line react-hooks/exhaustive-deps
  // 原地再點一次「人物」按鈕（seed 換新）也重新洗牌，和「列表」同一規則（杜杜龍 2026-12-07）。
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setOrder(shuffled(keys.split("|")));
    if (typeof document !== "undefined") document.getElementById("people-list-top")?.scrollIntoView({ block: "start" });
  }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => {
    const at = new Map(order.map((k, i) => [k, i]));
    return [...raw].sort((a, b) => (at.get(a.key) ?? 1e9) - (at.get(b.key) ?? 1e9));
  }, [raw, order]);
  // 一人可以有多張人物封面照（杜杜龍 2026-12-07）：每次洗牌（點「人物」、原地再點、重新進入）都從他的照片裡隨機挑一張。
  const photoOf = useMemo(() => new Map(raw.map((p) => [p.key, p.photoUrls?.length ? p.photoUrls[Math.floor(Math.random() * p.photoUrls.length)]! : p.photoUrl])), [raw, order]); // eslint-disable-line react-hooks/exhaustive-deps
  const pg = usePaged(people, "people-list-top", (p) => p.key);
  return (
    <View>
      <View nativeID="people-list-top" />
      <View style={[styles.box, { backgroundColor: c.surface, borderColor: c.border }]}>
      {pg.shown.map((p, i) => {
        // 第二行＝中心；年資改成頭像右下角的「等級」數字泡泡（杜杜龍 2026-12-13 選 E 款、不要外圈）；職稱放第三行、多個職稱 1 秒輪播（杜杜龍 2026-12-10）。
        const level = seniorityYears(p.joinDate);
        const line2 = p.center ? centerTitle(p.center) : "";
        const line3 = p.title; // 職稱照原文，不套用獎銜英文簡稱（杜杜龍 2026-12-13：「寰宇系統創辦人」被改成「寰宇系統F.」）
        return (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`${p.legal || p.name}${p.rankName ? ` ${p.rankName}` : ""}${line2 ? `，${line2}` : ""}${level ? `，等級 ${level}` : ""}${line3 ? `，${line3}` : ""}，教材 ${p.lessons} 堂，點一下認識他`}
            onPress={() => router.push(`/people?name=${encodeURIComponent(p.name)}`)}
            style={({ pressed }) => [styles.row, { borderColor: c.border, opacity: pressed ? 0.7 : 1 }, i === pg.shown.length - 1 && styles.last]}
          >
            <View>
              <PersonAvatar url={photoOf.get(p.key) ?? p.photoUrl} urls={p.photoUrls} size={54} name={p.name} />
              {level ? <LevelBubble level={level} /> : null}
            </View>
            <View style={[styles.mid, { justifyContent: "center", gap: 0 }]}>
              <AppText variant="callout" numberOfLines={1} style={BIG.name}>
                <AppText variant="callout" style={[BIG.name, { fontWeight: "800" }]}>{p.legal || p.name}</AppText>
                {p.rankName ? <AppText variant="callout" style={[BIG.name, { color: c.accentText, fontWeight: "400" }]}>{` ${shortRank(p.rankName)}`}</AppText> : null}
              </AppText>
              {line2 ? (
                <AppText variant="caption" tone="muted" numberOfLines={1} style={BIG.sub}>
                  {line2}
                </AppText>
              ) : null}
              {line3 ? (
                <AppText variant="caption" tone="muted" numberOfLines={2} style={BIG.sub}>
                  <RotatingTitle title={line3} />
                </AppText>
              ) : null}
            </View>
            {/* 獎章和首頁、我、認識他同一個寬度（BADGE_WIDTH，杜杜龍 2026-12-09），放在同寬欄位裡左右置中、上下置中，整排對齊同一條中線。 */}
            {p.rankBadge ? <View style={{ alignSelf: "center", justifyContent: "center" }}><StaticRankBadge url={p.rankBadge} label={p.rankName} art={p.rankBadgeArt} /></View> : null}
          </Pressable>
        );
      })}
      </View>
      <ListPager {...pg} />
    </View>
  );
}

/**
 * 等級泡泡（杜杜龍 2026-12-13 從十款選 E 款，不要頭像外圈）：頭像右下角的數字＝加入安麗的整數年資；
 * 顏色依段位：未滿 10 青銅、10 起白銀、20 起黃金、30 起白金、40 起鑽石。未滿 1 年或沒填年份不顯示。
 */
const LEVEL_TIERS: [number, string][] = [[40, "#1B6FA8"], [30, "#5F7D8C"], [20, "#B8860B"], [10, "#7D7D7D"], [0, "#8D5A35"]];
const lv = StyleSheet.create({
  bubble: { position: "absolute", right: -4, bottom: -2, minWidth: 22, height: 20, paddingHorizontal: 5, borderRadius: 10, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  text: { color: "#fff", fontSize: 12, fontWeight: "900", lineHeight: 14 },
});
function LevelBubble({ level }: { level: number }) {
  const bg = LEVEL_TIERS.find(([min]) => level >= min)![1];
  return (
    <View style={[lv.bubble, { backgroundColor: bg }]}>
      <Text style={lv.text}>{level}</Text>
    </View>
  );
}

/** 人物清單第二行＝職稱＋年資；多個職稱 1 秒換一個（杜杜龍 2026-12-10，lib/rotate.ts）。 */
function RotatingTitle({ title }: { title: string }) {
  return <>{useRotating(splitTitles(title))}</>;
}
