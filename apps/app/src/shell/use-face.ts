/** 大張的人物照輪播：播放器的封面、小圓球、聽的畫面用這一個（小頭像由 faces.web.tsx 換）。和頭像同一套：隨機、第一張也隨機、輪完才重複、每秒一張。 */
import { useEffect, useRef, useState } from "react";
import { Image } from "react-native";
import { useReducedMotion } from "@kit/theme";
import { FACE_MS, nextOf } from "./faces-core.ts";

export function useFace(list: readonly string[]): string | null {
  const still = useReducedMotion();
  const key = list.join("\n");
  const [now, setNow] = useState(() => ({ key, i: Math.floor(Math.random() * list.length) }));
  const at = useRef(now.i);
  useEffect(() => {
    const all = key ? key.split("\n") : [];
    at.current = Math.floor(Math.random() * all.length);
    setNow({ key, i: at.current });
    if (all.length < 2 || still) return;
    const bag: number[] = [];
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    // 下一張先載好才換，畫面不會黑一下；載不到的跳過。
    const turn = () => {
      timer = setTimeout(turn, FACE_MS);
      const i = nextOf(bag, all.length, at.current);
      void Image.prefetch(all[i]!).then(() => {
        if (!live) return;
        at.current = i;
        setNow({ key, i });
      }, () => undefined);
    };
    timer = setTimeout(turn, FACE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, still]);
  // 剛換成別人的那一瞬間，編號還是上一組的。
  return list[now.key === key ? now.i : 0] ?? null;
}
