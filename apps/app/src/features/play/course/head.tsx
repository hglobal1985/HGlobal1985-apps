/**
 * 課程名稱那一塊（kit 的 TitleBlock，全站同一個樣子）和四顆並排的按鈕（讚、留言、收藏、分享）。
 * 簡單畫面：只聽聲音、收藏、播放速度收進鈴鐺旁邊的「更多」。伺服器先畫的（stage/view/real/course.ts）要跟著一起改。
 */
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { ActKey, ActRow, TitleBlock } from "@kit/content";
import { count } from "@shared/text.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { factsOf } from "@shared/watch/steps.ts";
import { dayLine, placeLine } from "@shared/watch/when.ts";
import { hostLine } from "@shared/title-block.ts";
import { peek, put } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { choiceSheet, Menu, shareIcon } from "@kit/ui";
import { FollowButton } from "@/features/find/follow.tsx";
import { AddKey } from "@/features/lists/add.tsx";
import { setLike, useLiked } from "@/features/social/like.ts";
import { shareCourse, shareLesson } from "@/features/social/share.ts";
import { listenTo } from "../listen/start.ts";
import { player, playing } from "../player/store.ts";
import { RATES } from "../player/types.ts";
import { TurnHint } from "./turn-hint.tsx";

/** lesson＝現在這一筆（「只聽聲音」從它開始）。 */
export function Head({ page, lesson, onAdd }: { page: CoursePage; lesson: PageLesson | null; onAdd: () => void }) {
  const { simple } = useTheme();
  const { card } = page;
  const { state } = useSession();
  return (
    <TitleBlock
      // 系列只有這一門課：系列頁會自動跳回這裡，按了等於沒動，就只寫名字。
      from={card.series ? { name: card.series.name, href: page.up === "/find" ? undefined : `/series/${card.series.id}` } : card.place ? { name: card.place.name, href: card.place.path } : null}
      title={card.title}
      when={dayLine(card)}
      host={hostLine(card.hosts.map((h) => h.name), placeLine(card))}
      facts={factsOf(page)}
      wrapFacts={(x) => <TurnHint course={card.id}>{x}</TurnHint>}
      side={
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <FollowButton kind="course" id={card.id} follow={page.follow} path={`/courses/${card.id}`} />
          {simple ? <More member={state !== "guest"} onAdd={onAdd} onHear={lesson?.media && lesson.gate.open ? () => listenTo(card.id, lesson.id) : null} /> : null}
        </View>
      }
    />
  );
}
/** 簡單畫面：平常用不到的收在這裡。 */
function More({ member, onAdd, onHear }: { member: boolean; onAdd: () => void; onHear: (() => void) | null }) {
  const rate = playing.use((n) => n.rate);
  const pick = async () => {
    const x = await choiceSheet({ title: "播放速度", options: RATES.map((r) => ({ key: String(r), label: r === 1 ? "正常" : `${r} 倍`, selected: r === rate })) });
    if (x) player.rate(Number(x));
  };
  return (
    <Menu
      items={[
        onHear && { label: "只聽聲音", sub: "可以關掉螢幕", icon: "headset-outline", onPress: onHear },
        member && { label: "收藏", icon: "ph-bookmark-simple-bold", onPress: onAdd },
        { label: "播放速度", sub: rate === 1 ? "正常" : `${rate} 倍`, icon: "speedometer-outline", onPress: () => void pick() },
      ]}
    />
  );
}

/** lesson＝現在這一筆（讚和分享是它的）；started＝他已經按過播放或選過某一筆，分享就分享那一筆。 */
export function Acts({ page, lesson, started, onTalk }: { page: CoursePage; lesson: PageLesson | null; started: boolean; onTalk: () => void }) {
  const { big, simple } = useTheme();
  const { card } = page;
  const talks = talksOf(page);
  return (
    <ActRow>
      {lesson ? <LikeAct course={card.id} lesson={lesson} /> : null}
      {/* 字放很大時一格放不下「12 留言」：旁邊有圖示，只寫數字。 */}
      <ActKey icon="ph-chat-circle" label={!talks ? "留言" : big ? count(talks) : `${count(talks)} 留言`} say={talks ? `留言，現在 ${talks} 則` : undefined} onPress={onTalk} />
      {simple ? null : <AddKey what={{ kind: "course", id: card.id }} title={card.title} />}
      <ActKey icon={shareIcon()} label="分享" onPress={() => void (lesson && started ? shareLesson(lesson, card) : shareCourse(card))} />
    </ActRow>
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
      <ActKey icon={on ? "ph-thumbs-up-fill" : "ph-thumbs-up"} label={lesson.likes ? count(lesson.likes) : "讚"} on={on} say={on ? "已按讚，再按一次收回" : `說讚，現在 ${lesson.likes} 個`} onPress={press} />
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
