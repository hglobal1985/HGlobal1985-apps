/** 打開一個雲端檔案：播放、放大看圖、看文件、打開連結。檔案頁和找課的原地預覽用同一份，按下去做的事才會一樣。 */
import { type ReactNode, useState } from "react";
import { openOutside } from "@kit/layers";
import { flashText, Lightbox } from "@kit/ui";
import { type LockerFilePage, RESTING } from "@shared/locker.ts";
import { viewFile } from "../files/view.ts";
import { player } from "../play/player/store.ts";
import { filePath } from "./core.ts";
import { canEmbed } from "./embed";
import { type Main, mainOf } from "./open.ts";
import { placeOf } from "./stage.tsx";

export const fileUrl = (d: LockerFilePage, url: string) => ({ url, name: d.file.name, type: d.mime, size: d.file.bytes });
/** big＝放大看的那張圖，畫面最後放它；onHold＝長按那張圖。 */
export function useFileOpen(d: LockerFilePage, onHold?: () => void): { main: Main; embedded: boolean; open: () => void; play: (sec?: number) => void; big: ReactNode } {
  const { file: f } = d;
  const main = mainOf(d, canEmbed);
  const [big, setBig] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const play = (sec?: number) => {
    if (main.why) return flashText(main.why, "plain");
    if (d.play) player.openFile({ key: placeOf(f.id), title: f.name, sub: d.who.name, href: filePath(f.id), place: placeOf(f.id), source: d.play, soft: d.nas ? RESTING : undefined, cues: d.captions ? `/locker/files/${encodeURIComponent(f.id)}/captions` : null, pic: f.thumb ? { src: f.thumb } : null, ratio: f.width && f.height ? f.width / f.height : null, sec });
  };
  const open = () => {
    if (main.why) return flashText(main.why);
    if (main.key === "play") return play();
    if (main.key === "embed") return (player.pause(), setEmbedded(true));
    if (main.key === "image") return setBig(true);
    if (main.key === "link") return openOutside(f.link!);
    viewFile({ id: f.id, name: f.name, type: f.kind, size: f.bytes, ask: () => Promise.resolve(fileUrl(d, d.url!)), save: d.download || d.save ? () => Promise.resolve(fileUrl(d, d.download ?? "")) : undefined, gate: d.save });
  };
  return { main, embedded, open, play, big: big && d.url ? <Lightbox items={[{ url: d.url, caption: f.name }]} onHold={onHold} onClose={() => setBig(false)} /> : null };
}
