/** 影片的關鍵字：AI 讀、後台整理（負責：3 後台）。讀好的詞在目錄裡：lesson.words。 */
import type { Domain } from "../../kernel/domain.ts";
import { type Routes, get, post, put } from "../../kernel/router.ts";
import type { Tables } from "../../kernel/tables.ts";
import { decideWord, readNow, undoWords, wordLessons, wordsPage } from "./book.ts";
import { editLessonWords, lessonWords, rereadLesson, undoManyWords, undoPlayWords } from "./one.ts";
import { playWordsJob, wordsCron, wordsJob } from "./read.ts";

const routes: Routes = [
  get("/admin/words", "page:words", wordsPage),
  post("/admin/words", "page:words", decideWord),
  post("/admin/words/read", "page:words", readNow),
  get("/admin/words/lessons", "page:words", wordLessons),
  get("/admin/words/lessons/:id", "page:words", lessonWords),
  put("/admin/words/lessons/:id", "page:words", editLessonWords),
  post("/admin/words/lessons/:id/read", "page:words", rereadLesson),
];
const tables: Tables = {
  words: { what: "關鍵字的字典：留用、不要、併成同一個", backup: true },
  play_words: { what: "每一支影片的關鍵字", backup: true },
  play_word_state: { what: "每一支影片讀過關鍵字了沒、有沒有人改過", backup: true },
};
export const words: Domain = {
  name: "words", routes, tables,
  jobs: {
    "words.read": { label: "讀影片的關鍵字", lane: "heavy", maxTries: 2, guard: true, run: wordsJob },
    "words.play": { label: "照逐字稿再讀一次關鍵字", lane: "heavy", maxTries: 2, guard: true, run: playWordsJob },
  },
  crons: [{ name: "words.read", label: "看有沒有還沒讀關鍵字的影片", every: "30m", run: wordsCron }],
  undos: { words: undoWords, "words.play": undoPlayWords, "words.plays": undoManyWords },
};
