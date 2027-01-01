/** 問 AI：問上台的人、問影片、問整堂課；每一段影片的重點卡和三題小測驗（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { del, get, post, put } from "../../kernel/router.ts";
import { askHome, bankAgain, bankList, dropBank, editBank, undoBank } from "./admin.ts";
import { askBoard } from "./board.ts";
import { cardsOf, makeCards, saveCards, sweepCards, undoCards } from "./cards.ts";
import { pinAsk } from "./pins.ts";
import { addQ, dropQ, editQ, makeQ, qsHome, qsPerson, undoQ } from "./qs-admin.ts";
import { askNow, dropAsk, setOff, sweepAsks, undoDrop } from "./run.ts";
import { makeStarts } from "./starts.ts";
import { tables } from "./tables.ts";
import { addTaps, givePrizes, sweepTaps, tapBoard } from "./tap-board.ts";
import { tapGift } from "./taps.ts";
import { addBank, keepAsk, keptAsks, undoAdd, voteBank } from "./tools.ts";

export const ask: Domain = {
  name: "ask",
  tables,
  routes: [
    get("/ask/:kind/:id", "guest", (c) => askBoard(c)),
    post("/ask/:kind/:id", "guest", askNow),
    post("/ask/taps", "ready", tapGift),
    get("/tap-board", "member", tapBoard),
    post("/tap-board", "ready", addTaps),
    del("/ask/:id", "ready", dropAsk),
    put("/ask/person/:id/off", "ready", setOff),
    put("/ask/vote/:id", "ready", voteBank),
    put("/ask/add/:id", "ready", addBank),
    put("/ask/keep/:id", "ready", keepAsk),
    put("/ask/pin/:id", "ready", pinAsk),
    get("/ask/kept", "ready", keptAsks),
    get("/admin/ask/home", "page:ask", askHome),
    get("/admin/ask/bank", "page:ask", bankList),
    put("/admin/ask/bank/:id", "page:ask", editBank),
    post("/admin/ask/bank/:id/again", "page:ask", bankAgain),
    del("/admin/ask/bank/:id", "page:ask", dropBank),
    get("/admin/ask/qs", "page:ask", qsHome),
    get("/admin/ask/qs/person/:id", "page:ask", qsPerson),
    post("/admin/ask/qs/person/:id", "page:ask", addQ),
    post("/admin/ask/qs/make", "page:ask", makeQ),
    put("/admin/ask/qs/:id", "page:ask", editQ),
    del("/admin/ask/qs/:id", "page:ask", dropQ),
    get("/cards/:id", "guest", cardsOf),
    post("/cards/:id", "ready", makeCards),
    put("/cards/:id", "ready", saveCards),
  ],
  crons: [
    { name: "ask.prizes", label: "扭蛋排行榜：上週前三名送問 AI 次數", every: "daily@00:10", run: givePrizes },
    { name: "ask.taps", label: "清掉三個月前的扭蛋排行榜", every: "daily@04:20", run: sweepTaps },
    { name: "ask.starts", label: "讀每一堂的逐字稿，出「問 AI」的題目（後台打開才做）", every: "10m", minutes: 8, run: makeStarts },
    {
      name: "ask.sweep", label: "問 AI、重點卡做到一半中斷的收尾，把次數還給他", every: "10m",
      run: async (j) => {
        await sweepCards(j);
        return sweepAsks(j);
      },
    },
  ],
  undos: { "ask.drop": undoDrop, "cards.back": undoCards, "ask.bank": undoBank, "ask.add": undoAdd, "ask.q": undoQ },
};
