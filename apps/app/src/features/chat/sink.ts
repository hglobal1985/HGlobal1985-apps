/** 「＋」挑好的東西要送去哪裡：聊天室是一則一則傳出去；群發是先放進草稿。挑的畫面兩邊共用同一套。 */
import type { ChatPeer } from "@shared/chat.ts";
import type { LockerFile } from "@shared/locker.ts";
import type { Picked } from "@kit/ui";
import { push, sendText } from "./outbox.ts";
import { type At, sendFiles } from "./send-files.ts";

export type FileKindOut = "image" | "video" | "file";
export type Sink = {
  /** 按鈕上的字：「傳送」「加入」。 */
  word: string;
  files: (kind: FileKindOut, files: readonly Picked[]) => void;
  cloud: (files: readonly LockerFile[]) => void;
  text: (text: string) => void;
  people: (people: readonly ChatPeer[]) => void;
};
export const kindOut = (f: Pick<LockerFile, "kind">): FileKindOut => (f.kind === "image" || f.kind === "video" ? f.kind : "file");

export const chatSink = (at: At): Sink => ({
  word: "傳送",
  files: (kind, files) => sendFiles(at, kind, files),
  cloud: (files) => {
    for (const f of files) {
      const kind = kindOut(f);
      push(at, f.link ? { kind: "text", body: f.link } : { kind, body: f.name, file: { id: f.id, name: f.name, kind, size: f.bytes, ...(f.thumb ? { thumb: f.thumb } : {}), ...(f.width && f.height ? { ratio: f.width / f.height } : {}), ...(f.seconds ? { seconds: f.seconds } : {}) } }, { file: f.id });
    }
  },
  text: (text) => void sendText(at, text),
  people: (people) => {
    for (const p of people) push(at, { kind: "contact", body: p.name, person: p }, { person: p.id });
  },
});
