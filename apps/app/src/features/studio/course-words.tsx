/** 這張卡的設定 › 逐字稿：選哪一堂，看字、找一句話、改錯字、從頭再轉。改了馬上生效，不用按「發布」。只有超級管理員和他指定幫忙改稿的人有這一頁。 */
import { useState } from "react";
import { useDesk, useDoc } from "./desk.ts";
import { EmptyState, Select } from "@kit/ui";
import LessonWords, { hasWords } from "../speech/lesson-words.tsx";
import { fulls, listed, shownTitle } from "./order.ts";
import { Hint } from "./parts.tsx";

export default function CourseWords() {
  const desk = useDesk();
  const doc = useDoc((d) => d);
  const { lessons } = doc;
  // 剛加、還沒發布的，伺服器還不認得，不列。
  const saved = desk.course.use((x) => x.doc.lessons);
  const ids = [...listed(doc), ...fulls(doc)];
  const list = [...new Set(ids)].flatMap((id) => (saved[id] && lessons[id] && hasWords(saved[id]) ? [{ ...saved[id], title: shownTitle(doc, lessons[id]) }] : []));
  const [at, setAt] = useState<string | null>(null);
  const l = list.find((x) => x.id === at) ?? list[0];
  if (!l) return <EmptyState compact icon="ph-closed-captioning" title="還沒有可以看字的教材" body="放了影片、聲音或文件，發布以後，逐字稿會在這裡。" />;
  return (
    <>
      <Select label="哪一堂" value={l.id} options={list.map((x, i) => ({ key: x.id, label: `${i + 1}. ${x.title || "還沒有標題"}` }))} onChange={setAt} />
      <Hint>改字馬上生效，不用按「發布」。點一句，影片會從那裡開始播。</Hint>
      <LessonWords key={l.id} lesson={l} course={desk.id} path={`${desk.course.get().path}?lesson=${encodeURIComponent(l.id)}`} />
    </>
  );
}
