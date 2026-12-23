import { useLocalSearchParams } from "expo-router";
import { CommentBoard } from "@/features/comments/comment-board";
import { Screen } from "@/ui";

/** 完整留言板：從課程頁的留言彈出面板上拉（或按「完整留言板」）進入；全文與所有操作直接顯示，focus 是帶進來的那一則。 */
export default function CommentsScreen() {
  const { courseId, focus, lesson } = useLocalSearchParams<{ courseId: string; focus?: string; /** 只看這一筆教材的留言（從短影音進來）。 */ lesson?: string }>();
  return (
    <Screen header={false}>
      <CommentBoard courseId={courseId} full lessonId={lesson} focusId={focus} />
    </Screen>
  );
}
