/** 問 AI：問上台的人、問影片、問整堂課；每一段影片的重點卡和三題小測驗（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { del, get, post, put } from "../../kernel/router.ts";
import { askHome, bankAgain, bankList, dropBank, editBank, undoBank } from "./admin.ts";
import { askBoard } from "./board.ts";
import { cardsOf, makeCards, saveCards, sweepCards, undoCards } from "./cards.ts";
import { pinAsk } from "./pins.ts";
import { askNow, dropAsk, setOff, sweepAsks, undoDrop } from "./run.ts";
import { makeStarts } from "./starts.ts";
import { tables } from "./tables.ts";
import { addBank, keepAsk, keptAsks, undoAdd, voteBank } from "./tools.ts";

export const ask: Domain = {
  name: "ask",
  tables,
  routes: [
    get("/ask/:kind/:id", "guest", (c) => askBoard(c)),
    post("/ask/:kind/:id", "guest", askNow),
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
    get("/cards/:id", "guest", cardsOf),
    post("/cards/:id", "ready", makeCards),
    put("/cards/:id", "ready", saveCards),
  ],
  crons: [
    { name: "ask.starts", label: "照每一位上台的人講過的內容，整理「問 AI」的建議問題", every: "10m", minutes: 8, run: makeStarts },
    {
      name: "ask.sweep", label: "問 AI、重點卡做到一半中斷的收尾，把次數還給他", every: "10m",
      run: async (j) => {
        await sweepCards(j);
        return sweepAsks(j);
      },
    },
  ],
  undos: { "ask.drop": undoDrop, "cards.back": undoCards, "ask.bank": undoBank, "ask.add": undoAdd },
};
