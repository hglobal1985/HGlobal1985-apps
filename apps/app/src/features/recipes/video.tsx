/** 食譜裡的影片（手機 App 版）：先打開原本的網站。網頁版是 video.web.tsx，直接在這一頁播。 */
import { openOutside } from "@kit/layers";
import { VideoCover } from "./video-cover.tsx";

export type VideoProps = { type: "youtube" | "gj"; id: string; title: string };
export function RecipeVideo({ type, id, title }: VideoProps) {
  return <VideoCover type={type} id={id} title={title} onPress={() => openOutside(type === "gj" ? `https://www.ganjingworld.com/video/${id}` : `https://www.youtube.com/watch?v=${id}`)} />;
}
