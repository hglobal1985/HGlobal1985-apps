/** 短影音按了才打開的面板：留言和完整說明（影片縮到上面繼續播）、誰說讚、收藏。 */
import { useEffect, useRef } from "react";
import { View } from "react-native";
import type { Reel, ReelStage } from "@shared/stage.ts";
import { dayText } from "@shared/time.ts";
import type { TileRef } from "@shared/walk/tile.ts";
import { go } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Text } from "@kit/ui";
import { AddSheet } from "@/features/lists/add.tsx";
import { Linked } from "@/features/social/linked.tsx";
import { LikersSheet } from "@/features/social/talk/likers.tsx";
import { TalkSheet } from "@/features/social/talk/sheet.tsx";
import { titleOf } from "../../../stage/view/text.ts";

export type Panel = { type: "comments" | "save" | "likers" | "desc"; reel: Reel };
/** 放進清單的是哪一個：教材本身；開場短影音沒有自己的頁，放它的系列或品牌；微信影片放那個檔案。 */
const tile = (r: Reel): TileRef => (r.lessonId ? { kind: "lesson", id: r.lessonId, ...(r.courseId ? { on: r.courseId } : {}) } : r.target.kind === "file" ? { kind: "file", id: r.target.id } : { kind: r.owner.kind as "series" | "course" | "brand", id: r.owner.id });

/** stage＝null：手機 App 版的舞台在內嵌網頁裡，影片不跟著縮，其他一樣。 */
export default function Panels({ stage, what, onClose }: { stage: ReelStage | null; what: Panel; onClose: () => void }) {
  const r = what.reel;
  // 開著的時候，播完先不要換下一支：看到一半底下換掉會搞混。
  useEffect(() => {
    stage?.hold(true);
    return () => (stage?.hold(false), stage?.talk(0));
  }, [stage]);
  if (what.type === "likers") return <LikersSheet kind={r.target.kind} id={r.target.id} onClose={onClose} />;
  if (what.type === "save") return <AddSheet what={tile(r)} title={r.target.kind === "clip" ? r.owner.name : titleOf(r)} onClose={onClose} />;
  return <Talk stage={stage} r={r} intro={what.type === "desc"} onClose={onClose} />;
}
function Talk({ stage, r, intro, onClose }: { stage: ReelStage | null; r: Reel; intro: boolean; onClose: () => void }) {
  const { width, height } = useLayout();
  const at = { ...r.target, lesson: r.lessonId };
  const sec = () => stage?.state().sec ?? r.start;
  // 轉方向時重新擺一次（直的縮成小卡、橫的不縮）；剛打開那一次由面板帶著滑上來。
  const size = useRef("");
  useEffect(() => {
    const now = `${width}x${height}`;
    if (size.current && size.current !== now) stage?.talk(1);
    size.current = now;
  }, [stage, width, height]);
  return (
    <TalkSheet
      of={at}
      to={at}
      faces
      beside={stage ? { ...stage.room(), move: stage.talk } : undefined}
      intro={intro ? <About r={r} onFull={() => go(stage?.full() ?? r.href)} /> : undefined}
      when={() => (r.lessonId ? { raw: sec(), shown: sec() } : null)}
      onSeek={(x) => x.sec && go(`${r.href}&at=${Math.floor(x.sec.raw)}`)}
      onCount={(n) => stage?.patch(r.target, { comments: n })}
      onClose={onClose}
    />
  );
}
/** 完整的說明：叫什麼、誰講的、哪一天、在講什麼。 */
function About({ r, onFull }: { r: Reel; onFull: () => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(8), paddingBottom: sp(6) }}>
      <Text variant="headline">{titleOf(r)}</Text>
      {r.who || r.date ? <Text tone="muted">{[r.who, dayText(r.date)].filter(Boolean).join("・")}</Text> : null}
      {r.desc ? <Linked text={r.desc} /> : null}
      <Button variant="secondary" icon="play" label={r.lessonId ? "看完整版" : r.target.kind === "file" ? "看這支影片" : "看這個系列"} onPress={onFull} />
    </View>
  );
}
