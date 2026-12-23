import { useEffect, useRef } from "react";
import { dropBootWait } from "@/lib/first-feed";
import { mountGuide, type GuideOptions } from "./guide";

/** 引導頁放進 App 畫面裡用（後台「LINE 引導頁」；伺服器沒有直接送引導頁時也由它頂上）。內容與動畫都在 guide.ts。 */
export function OpenGuide({ garden, look, demo }: GuideOptions) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => dropBootWait(), []); // 開站等待畫面不可以蓋住引導頁
  useEffect(() => mountGuide(box.current!, { garden, look, demo }), [garden, look, demo]);
  return <div ref={box} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }} />;
}
