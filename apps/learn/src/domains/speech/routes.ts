/** 逐字稿的網址。誰看得到在 readers.ts；後台的照各頁的權限。 */
import { grabOne, grabStep } from "./vda-grab.ts";
import { SPEECH_WORD, type SpeechWord } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { board, detail, groups, listAll, pickView, remove, repolish, start, stop } from "./admin.ts";
import { fileCaptions } from "./cues.ts";
import { decideFix, fixText, listFixes, lookAgain } from "./fixes.ts";
import { dropWord, myWords, pasteWords, saveWord, siteWords, tryWords } from "./glossary.ts";
import { approve, cancel, quote } from "./paid.ts";
import { retryPulls } from "./pulls.ts";
import { mayRead, readerFind, readerList, setReader } from "./readers.ts";
import { filePlace, fileSpeech, lessonPlace, lessonSpeech, saveSummary, showFile, speechDoc, startFile, startLesson } from "./view.ts";
import { giveSound, ytBoard, ytTest } from "./yt-admin.ts";

const words = async (list: Promise<SpeechWord[]>, max: number): Promise<{ items: SpeechWord[]; max: number }> => ({ items: await list, max });
const mine = (c: Ctx): string => c.me.id;

export const routes: Routes = [
  get("/speech/lesson/:id", "guest", lessonSpeech),
  get("/speech/lesson/:id/text.txt", "guest", async (c) => speechDoc(c, await lessonPlace(c))),
  put("/speech/lesson/:id/text", "member", async (c) => fixText(c, await lessonPlace(c))),
  post("/speech/lesson/:id/start", "super", startLesson),
  get("/speech/file/:id", "guest", fileSpeech),
  get("/locker/files/:id/captions", "guest", fileCaptions, { calm: true }),
  get("/speech/file/:id/text.txt", "guest", async (c) => speechDoc(c, await filePlace(c))),
  put("/speech/file/:id/text", "member", async (c) => fixText(c, await filePlace(c))),
  post("/speech/file/:id/start", "member", startFile),
  put("/speech/file/:id", "member", showFile),
  put("/speech/file/:id/summary", "member", saveSummary),

  get("/me/glossary", "member", (c) => words(myWords(c, mine(c)), SPEECH_WORD.mine)),
  post("/me/glossary", "member", (c) => saveWord(c, mine(c), null)),
  put("/me/glossary/:word", "member", (c) => saveWord(c, mine(c), c.params["word"]!)),
  del("/me/glossary/:word", "member", (c) => dropWord(c, mine(c))),

  get("/speech/may", "guest", async (c) => ({ on: await mayRead(c) })),
  get("/admin/speech-readers", "super", readerList),
  get("/admin/speech-readers/find", "super", readerFind),
  put("/admin/speech-readers/:member", "super", (c) => setReader(c, true)),
  del("/admin/speech-readers/:member", "super", (c) => setReader(c, false)),

  get("/admin/speech", "page:speech", board),
  get("/admin/speech/list", "page:speech", listAll),
  get("/admin/speech/groups", "page:speech", groups),
  post("/admin/speech/start", "page:speech", start),
  post("/admin/speech/stop", "page:speech", stop),
  post("/admin/speech/quote", "page:speech", quote),
  post("/admin/speech/approve", "page:speech", approve),
  post("/admin/speech/cancel", "page:speech", cancel),
  post("/admin/speech/sound", "page:speech", giveSound),
  get("/admin/speech/one", "page:speech", detail),
  del("/admin/speech/one", "page:speech", remove),
  put("/admin/speech/one/view", "page:speech", pickView),
  post("/admin/speech/one/polish", "page:speech", repolish),

  get("/admin/glossary", "page:glossary", (c) => words(siteWords(c), SPEECH_WORD.all)),
  post("/admin/glossary", "page:glossary", (c) => saveWord(c, "", null)),
  post("/admin/glossary/paste", "page:glossary", pasteWords),
  post("/admin/glossary/try", "page:glossary", tryWords),
  put("/admin/glossary/:word", "page:glossary", (c) => saveWord(c, "", c.params["word"]!)),
  del("/admin/glossary/:word", "page:glossary", (c) => dropWord(c, "")),

  get("/admin/fixes", "page:fixes", listFixes),
  post("/admin/fixes/:id", "page:fixes", decideFix),
  post("/admin/fixes/:id/again", "page:fixes", lookAgain),

  get("/admin/yt-audio", "page:yt-audio", ytBoard),
  post("/admin/yt-audio/test", "page:yt-audio", ytTest),
  post("/admin/yt-audio/again", "page:yt-audio", retryPulls),
  post("/admin/yt-audio/grab", "page:yt-audio", grabOne),
  post("/admin/yt-audio/grab/step", "page:yt-audio", grabStep),
];
