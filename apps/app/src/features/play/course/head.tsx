/**
 * 課程名稱、一行說明、四顆並排的按鈕（讚、留言、收藏、分享）。
 * 簡單畫面：只聽聲音、訂閱、收藏、播放速度收進右上角的「更多」。伺服器先畫的（stage/view/real/course.ts）要跟著一起改。
 */
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { count } from "@shared/text.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { factsOf, numbersIn } from "@shared/watch/steps.ts";
import { whenLine } from "@shared/watch/when.ts";
import { api, errorText, mutate, peek, put } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { choiceSheet, flashText, Icon, IconButton, type IconName, Menu, Press, shareIcon, Text } from "@kit/ui";
import { setLike, useLiked } from "@/features/social/like.ts";
import { shareCourse, shareLesson } from "@/features/social/share.ts";
import { listenTo } from "../listen/start.ts";
import { player, playing } from "../player/store.ts";
import { RATES } from "../player/types.ts";
import { TurnHint } from "./turn-hint.tsx";

/** lesson＝現在這一筆（「只聽聲音」從它開始）。 */
export function Head({ page, lesson, onAdd }: { page: CoursePage; lesson: PageLesson | null; onAdd: () => void }) {
  const { c, sp, simple } = useTheme();
  const { card } = page;
  const { state } = useSession();
  const path = `/courses/${card.id}`;
  const follow = () => {
    if (state === "guest") return go("/gate");
    const on = !page.follow.on;
    void mutate<CoursePage>(path, (p) => ({ ...p, follow: { on, n: Math.max(0, p.follow.n + (on ? 1 : -1)) } }), () => api("POST", "/follow", { kind: "course", id: card.id, on })).then(
      () => flashText(on ? "有新的教材會通知你" : "不再通知"),
      (e) => flashText(errorText(e), "bad"),
    );
  };
  const when = whenLine(card);
  return (
    <View style={{ gap: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
        <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
          <Text role="heading" style={{ fontSize: 23, lineHeight: 31, fontWeight: "800" }}>
            {card.title}
          </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 }}>
              {card.series && page.up === "/find" ? (
                // 系列只有這一門課：系列頁會自動跳回這裡，按了等於沒動，就只寫名字。
                <Text variant="callout" tone="muted">
                  {card.series.name}
                </Text>
              ) : card.series || card.place ? (
                // 字只有 20 高，手指不好按：四周多出來的留白也算（用負的外距抵掉，版面不變）。
                <Press href={card.series ? `/series/${card.series.id}` : card.place!.path} squeeze="none" style={{ paddingVertical: 13, marginVertical: -13, paddingHorizontal: 8, marginHorizontal: -8 }}>
                  <Text variant="callout" tone="accent" bold>
                    {(card.series ?? card.place!).name}
                  </Text>
                </Press>
              ) : null}
            </View>
          {when ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="calendar-outline" size={18} color={c.accentText} />
              <Text variant="callout" style={{ flexShrink: 1 }}>
                {when}
              </Text>
            </View>
          ) : null}
        </View>
        {simple ? <More on={page.follow.on} member={state !== "guest"} onFollow={follow} onAdd={onAdd} onHear={lesson?.media && lesson.gate.open ? () => listenTo(card.id, lesson.id) : null} /> : <IconButton icon={page.follow.on ? "notifications" : "notifications-outline"} label={page.follow.on ? "已訂閱，按一下取消" : "訂閱這門課，有新的教材通知我"} color={page.follow.on ? c.accentText : c.textMuted} onPress={follow} />}
      </View>
      <TurnHint course={card.id}>
        <Facts list={factsOf(page)} />
      </TurnHint>
    </View>
  );
}
/** 幾堂、多久、幾次觀看、幾人訂閱：一整排，中間一條細線；字放很大時整項換到下一行，不會從中間斷開。伺服器先畫的那一份在 stage/view/real/course.ts。 */
function Facts({ list }: { list: readonly string[] }) {
  const { c, sp } = useTheme();
  if (!list.length) return null;
  return (
    // 每一項左邊都有細線；整排往左推一格再裁掉，每一行最前面那一條就看不到。
    <View style={{ overflow: "hidden" }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: sp(4), marginLeft: -(sp(10) + 1) }}>
        {list.map((x) => (
          <View key={x} style={{ paddingHorizontal: sp(10), borderLeftWidth: 1, borderLeftColor: c.border }}>
            <Text variant="callout" tone="muted" lines={1}>
              {numbersIn(x).map((t, i) => (i % 2 ? <Text key={i} variant="callout" bold>{t}</Text> : t))}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
/** 簡單畫面：平常用不到的收在這裡。 */
function More({ on, member, onFollow, onAdd, onHear }: { on: boolean; member: boolean; onFollow: () => void; onAdd: () => void; onHear: (() => void) | null }) {
  const rate = playing.use((n) => n.rate);
  const pick = async () => {
    const x = await choiceSheet({ title: "播放速度", options: RATES.map((r) => ({ key: String(r), label: r === 1 ? "正常" : `${r} 倍`, selected: r === rate })) });
    if (x) player.rate(Number(x));
  };
  return (
    <Menu
      items={[
        onHear && { label: "只聽聲音", sub: "可以關掉螢幕", icon: "headset-outline", onPress: onHear },
        { label: on ? "不要再通知我" : "有新的教材通知我", icon: on ? "notifications" : "notifications-outline", onPress: onFollow },
        member && { label: "收藏", icon: "ph-bookmark-simple-bold", onPress: onAdd },
        { label: "播放速度", sub: rate === 1 ? "正常" : `${rate} 倍`, icon: "speedometer-outline", onPress: () => void pick() },
      ]}
    />
  );
}

/** lesson＝現在這一筆（讚和分享是它的）；started＝他已經按過播放或選過某一筆，分享就分享那一筆。 */
export function Acts({ page, lesson, started, onTalk, onAdd }: { page: CoursePage; lesson: PageLesson | null; started: boolean; onTalk: () => void; onAdd: () => void }) {
  const { sp, big, simple } = useTheme();
  const { card } = page;
  const talks = talksOf(page);
  return (
    <View style={{ flexDirection: "row", gap: sp(8) }}>
      {lesson ? <LikeAct course={card.id} lesson={lesson} /> : null}
      {/* 字放很大時一格放不下「12 留言」：旁邊有圖示，只寫數字。 */}
      <Act icon="ph-chat-circle" label={!talks ? "留言" : big ? count(talks) : `${count(talks)} 留言`} say={talks ? `留言，現在 ${talks} 則` : undefined} onPress={onTalk} />
      {simple ? null : <Act icon="ph-bookmark-simple-bold" label="收藏" onPress={onAdd} />}
      <Act icon={shareIcon()} label="分享" onPress={() => void (lesson && started ? shareLesson(lesson, card) : shareCourse(card))} />
    </View>
  );
}
/** 整門課的留言（含每一筆教材的）。同一支影片在這門課放了兩次，留言是同一份，只算一次。 */
export const talksOf = ({ comments, lessons }: CoursePage): number => comments + [...new Map(lessons.map((l) => [l.play, l.comments])).values()].reduce((a, b) => a + b, 0);

function LikeAct({ course, lesson }: { course: string; lesson: PageLesson }) {
  const on = useLiked("play", lesson.play, lesson.liked, lesson.id);
  const box = useRef<HostInstance>(null);
  const press = () => {
    const paint = (yes: boolean, n?: number) => paintLike(course, lesson.play, yes, n);
    const send = (at?: { x: number; y: number }) => void setLike("play", lesson.play, !on, paint, at);
    if (box.current) box.current.measureInWindow((x, y, w) => send({ x: x + w / 2, y }));
    else send();
  };
  return (
    <View ref={box} collapsable={false} style={{ flex: 1 }}>
      <Act icon={on ? "ph-thumbs-up-fill" : "ph-thumbs-up"} label={lesson.likes ? count(lesson.likes) : "讚"} on={on} say={on ? "已按讚，再按一次收回" : `說讚，現在 ${lesson.likes} 個`} onPress={press} />
    </View>
  );
}
/** 課程頁上同一支影片的讚一起變。 */
export const paintLike = (course: string, play: string, on: boolean, n?: number): void =>
  paint(course, (p) => ({ ...p, lessons: p.lessons.map((l) => (l.play === play ? { ...l, liked: on, likes: n ?? Math.max(0, l.likes + (l.liked === on ? 0 : on ? 1 : -1)) } : l)) }));
/** 只改畫面上的數字，不用整頁重抓。 */
export function paint(course: string, change: (p: CoursePage) => CoursePage): void {
  const path = `/courses/${course}`;
  const old = peek<CoursePage>(path);
  if (old) put(path, change(old));
}

function Act({ icon, label, say, on, onPress }: { icon: IconName; label: string; say?: string; on?: boolean; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press label={say ?? label} aria-pressed={on} sound={on === undefined ? "tap" : false} onPress={onPress} style={{ flex: 1, minHeight: sz(58), borderRadius: 12, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, alignItems: "center", justifyContent: "center", gap: 2 }}>
      <Icon name={icon} size={24} color={c.accentText} />
      <Text variant="caption" bold tone="accent" lines={1}>
        {label}
      </Text>
    </Press>
  );
}
