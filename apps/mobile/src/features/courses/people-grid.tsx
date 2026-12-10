import { splitTitles, useRotating } from "@/lib/rotate";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import type { PersonCard } from "@/api/client";
import { centerTitle } from "@/features/format";
import { seniorityText } from "@/features/member-header";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { StaticRankBadge } from "@/features/rank-badge";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { AppText, EmptyState, ErrorView, GuestGate, LoadingView } from "@/ui";
import { styles } from "./chapter-list";
import { ListPager, usePaged } from "./list-pager";

/**
 * 課程頁「人物」（杜杜龍 2026-12-07）：所有分享者——人物封面照（一人多張時每次洗牌隨機挑一張開始、之後自動輪播，杜杜龍 2026-12-08）、姓名、獎銜、職稱、中心、年資、教材堂數。
 * **順序隨機**：每次點「人物」（包含已在人物時原地再點一次，和「列表」同一規則）或重新進入都重新洗牌（杜杜龍 2026-12-07，不再教材多的排前面）。
 * **版面和「列表」一致（杜杜龍 2026-12-07）**：一人一列、同一份窄列樣式（chapter-list 的 styles，列與列相黏、細線分隔，杜杜龍 2026-12-08）、一頁 20 位、同一個分頁（list-pager）；
 * 左邊人物封面照（圓形，高度和列表縮圖一樣）；右邊第一行「名字 獎銜」、第二行「職稱 中心 年資」，右側靠右放獎銜的獎章圖（靜態、不要動畫；中央沒有獎章就不放），不顯示堂數（杜杜龍 2026-12-08 移除「N 堂」標籤）。
 * 點一列前往「認識他」個人頁（/people?name=，已綁定會員會自動顯示會員資料）。需登入。
 * 搜尋（杜杜龍 2026-12-10，取代「按搜尋切到單元」）：在「人物」按搜尋就留在人物，只比對列表用到的欄位——名字、暱稱、職稱、中心、獎銜（不分大小寫、忽略空白）。
 * 人名同音／錯字（杜杜龍 2026-12-10）：另外用讀音比對名字與暱稱，同音字、近音（ㄓㄗ、ㄣㄥ不分）、3 個字以上打錯 1 個字也找得到，排在完全符合的後面。
 */
export function PeopleGrid({ seed = 0, query = "" }: { seed?: number; query?: string }) {
  const { member } = useSession();
  const list = useApi<{ people: PersonCard[] }>(member ? "/people/list" : null);
  // 人名同音／錯字（杜杜龍 2026-12-10：打「洪引淳」也要找到「洪穎淳」）：查詢有兩個以上中文字時，請伺服器轉成讀音（停 0.3 秒才送），跟每人的 sounds 比對。
  const zh = query.replace(/\s+/g, "");
  const [soundQ, setSoundQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSoundQ((zh.match(/[\u3400-\u9fff]/g) ?? []).length >= 2 ? zh : ""), 300);
    return () => clearTimeout(t);
  }, [zh]);
  const sound = useApi<{ syl: string[] }>(member && soundQ ? `/people/sound?q=${encodeURIComponent(soundQ)}` : null);
  const qSyl = soundQ && soundQ === zh ? sound.data?.syl ?? [] : [];
  if (!member) return <GuestGate icon="people-outline" body="登入後可以認識所有分享者。" />;
  if (list.error && !list.data) return <ErrorView message={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingView />;
  if (!list.data.people.length) return <EmptyState icon="people-outline" title="還沒有分享者" />;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (p: PersonCard) => [p.name, p.nick ?? "", p.title, p.center, p.center ? centerTitle(p.center) : "", p.rankName].join(" ").toLowerCase();
  const exact = words.length ? list.data.people.filter((p) => words.every((w) => hay(p).includes(w))) : list.data.people;
  const near = words.length && qSyl.length ? list.data.people.filter((p) => !exact.includes(p) && (p.sounds ?? []).some((snd) => soundMatch(snd.split(" "), qSyl))) : [];
  const shown = [...exact, ...near];
  if (!shown.length) return <EmptyState icon="people-outline" title="找不到符合的人物" body="可以搜尋名字、暱稱、職稱、中心、獎銜。" />;
  return <PeopleRows key={words.length ? "q" : "all"} people={shown} seed={seed} />;
}

/**
 * 讀音比對（杜杜龍 2026-12-10）：讀音已在伺服器做近音正規化（zh＝z、ing＝in…，不分聲調）。
 * 2 個字：讀音要完全相同（洪引＝洪穎）；3 個字以上：可以差 1 個字（打錯一個字也找得到）。
 */
export function soundMatch(s: string[], q: string[]): boolean {
  const m = q.length;
  if (!m) return false;
  const k = m >= 3 ? 1 : 0;
  let prev = Array.from({ length: m + 1 }, (_, i) => i);
  for (const ch of s) {
    const cur = [0];
    for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i]! + 1, cur[i - 1]! + 1, prev[i - 1]! + (q[i - 1] === ch ? 0 : 1));
    if (cur[m]! <= k) return true;
    prev = cur;
  }
  return false;
}

/** 洗牌（每次進入「人物」重新排一次）。 */
function shuffled<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function PeopleRows({ people: raw, seed }: { people: PersonCard[]; seed: number }) {
  const { c } = useTheme();
  // 每次點「人物」（畫面重新掛上）或回到課程頁（重新取得焦點）都重新洗牌；同一次瀏覽中換頁、重新讀取資料不會一直跳動。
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
        // 第二行＝頭銜＋年資；中心獨立放第三行（杜杜龍 2026-12-10）。
        const line2 = [p.title, seniorityText(p.joinDate)].filter(Boolean).join(" ");
        const line3 = p.center ? centerTitle(p.center) : "";
        return (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}${p.rankName ? ` ${p.rankName}` : ""}${line2 ? `，${line2}` : ""}${line3 ? `，${line3}` : ""}，教材 ${p.lessons} 堂，點一下認識他`}
            onPress={() => router.push(`/people?name=${encodeURIComponent(p.name)}`)}
            style={({ pressed }) => [styles.row, { borderColor: c.border, opacity: pressed ? 0.7 : 1 }, i === pg.shown.length - 1 && styles.last]}
          >
            <PersonAvatar url={photoOf.get(p.key) ?? p.photoUrl} urls={p.photoUrls} size={54} name={p.name} />
            <View style={[styles.mid, { justifyContent: "center" }]}>
              <AppText variant="callout" numberOfLines={1}>
                <AppText variant="callout" style={{ fontWeight: "800" }}>{p.name}</AppText>
                {p.rankName ? <AppText variant="callout" style={{ color: c.accentText, fontWeight: "400" }}>{` ${p.rankName}`}</AppText> : null}
              </AppText>
              {line2 ? (
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  <RotatingLine2 title={p.title} seniority={seniorityText(p.joinDate)} />
                </AppText>
              ) : null}
              {line3 ? (
                <AppText variant="caption" tone="muted" numberOfLines={1}>
                  {line3}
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

/** 人物清單第二行＝職稱＋年資；多個職稱 1 秒換一個（杜杜龍 2026-12-10，lib/rotate.ts）。 */
function RotatingLine2({ title, seniority }: { title: string; seniority: string }) {
  const t = useRotating(splitTitles(title));
  return <>{[t, seniority].filter(Boolean).join(" ")}</>;
}
