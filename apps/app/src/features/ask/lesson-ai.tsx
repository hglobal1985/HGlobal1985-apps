/**
 * 課程頁的「AI」分頁：重點、小測驗、問 AI。影片留在上面（電腦在左邊），點了從那一句開始播。
 * 這一筆沒有逐字稿、但整堂課有別的影片有，還是可以問整堂課。
 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, ErrorView, SegmentTabs, SkeletonRows } from "@kit/ui";
import { SOON } from "@shared/asks.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { canCards } from "@shared/watch/steps.ts";
import { AskCard } from "./card.tsx";
import { CardsPart } from "./cards.tsx";
import { type AskAt, askPath, followOf, sendAsk, useDesk } from "./store.ts";
import { Asked, Talk, useBoard } from "./talk.tsx";

type Part = "points" | "quiz" | "ask";
export default function LessonAi({ page, l }: { page: CoursePage; l: PageLesson }) {
  const { sp } = useTheme();
  const mine = canCards(l);
  const [part, setPart] = useState<Part>(mine ? "points" : "ask");
  const off = mine ? undefined : true;
  return (
    <View style={{ gap: sp(12) }}>
      <Chips<Part>
        options={[
          { key: "points", label: "重點", icon: "ph-list-numbers", off },
          { key: "quiz", label: "小測驗", icon: "ph-exam", off },
          { key: "ask", label: "問 AI", icon: "ph-sparkle" },
        ]}
        value={part}
        onChange={setPart}
      />
      {part === "ask" ? <AskHere page={page} l={l} mine={mine} /> : <CardsPart at={{ id: l.id, on: page.card.id, title: l.title }} part={part} onPart={setPart} />}
    </View>
  );
}
function AskHere({ page, l, mine }: { page: CoursePage; l: PageLesson; mine: boolean }) {
  const { sp } = useTheme();
  const all = page.card.kind === "list" ? "整個清單" : "整堂課";
  const said = page.lessons.filter((x) => x.said).length;
  const [wide, setWide] = useState(!mine);
  const one = page.lessons.length < 2;
  const video = !!l.media;
  const at: AskAt = wide ? { kind: "course", id: page.card.id, name: all } : { kind: "lesson", id: l.id, name: video ? "這支影片" : "這一筆" };
  return (
    <View style={{ gap: sp(14) }}>
      <Board
        key={askPath(at)}
        at={at}
        here={page.card.id}
        title={wide ? `問${all}` : video ? "問這支影片" : "問這一筆教材"}
        top={
          one ? null : (
            <SegmentTabs<"one" | "all">
              options={[
                { key: "one", label: video ? "這支影片" : "這一筆", off: mine ? undefined : SOON },
                { key: "all", label: all, off: said ? undefined : SOON },
              ]}
              value={wide ? "all" : "one"}
              onChange={(k) => setWide(k === "all")}
            />
          )
        }
      />
    </View>
  );
}
function Board({ at, here, title, top }: { at: AskAt; here: string; title: string; top: React.ReactNode }) {
  const { data: board, fail, reload } = useBoard(at);
  const { last } = useDesk(askPath(at));
  if (!board) return fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={3} />;
  const what = at.kind === "course" ? `AI 讀完 ${board.reads} 支影片才回答` : "AI 讀完整份內容才回答";
  return (
    <>
      <AskCard at={at} board={board} title={title} sub={board.barred ? "問題和回答大家都看得到" : `${what}，問題和回答大家都看得到`} placeholder="聽不懂的、想知道怎麼做的，都可以問" top={top} onSend={(q) => void sendAsk(at, q, followOf(board.items, last))} />
      <Talk at={at} board={board} here={here} />
      <Asked at={at} board={board} here={here} />
    </>
  );
}
