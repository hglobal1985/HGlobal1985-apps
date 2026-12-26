/** 背景音樂：什麼時候播、什麼時候讓開都在這裡決定（怎麼發出聲音看 @kit/feel/music）。畫面上看不到東西。 */
import { usePathname } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { useHushed, useVoice } from "@kit/feel";
import { music } from "@kit/feel/music";
import { useFront } from "@kit/session";
import { useSkin } from "@kit/skin";
import { usePrefs } from "@kit/store";
import { musicFor } from "@shared/music.ts";
import { isQuiet } from "./music-where.ts";

export default function Music() {
  const set = useFront("music");
  const { music: want } = usePrefs();
  const voice = useVoice();
  const hushed = useHushed();
  const path = usePathname();
  const [seen, setSeen] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const s = AppState.addEventListener("change", (x) => setSeen(x === "active"));
    return () => s.remove();
  }, []);
  // 每一款佈景放自己的歌：換佈景，歌也跟著換。
  const { id: skin } = useSkin();
  const list = useMemo(() => (set ? musicFor(set, skin) : []), [set, skin]);
  const play = !!set?.on && want && !voice && !hushed && seen && !isQuiet(path) && list.length > 0;
  const volume = set?.volume ?? 0;
  useEffect(() => {
    if (!play) return music.pause();
    // 剛換頁的那一秒讓畫面先出來：合成一首要算一陣子，會卡住換頁。
    const wait = setTimeout(() => music.play(list, volume), 1200);
    return () => clearTimeout(wait);
  }, [play, list, volume]);
  useEffect(() => () => music.pause(), []);
  return null;
}
