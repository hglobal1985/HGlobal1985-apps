/**
 * 會自己換的封面：中心、課程、系列都用這一個（杜杜龍 2027-01-01），設定在後台「相簿 › 中心封面」，中心可以改自己的。
 * 橫的一次一張；直的並排、填滿不留白（可以裁邊）；只有一張直的才整張放，旁邊空的地方用同一張的模糊版墊著。
 */
import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { fromPic, Img, PhotoShow, Press } from "@kit/ui";
import type { ReelShot, ReelShow } from "@shared/walk/center.ts";
import { endless, fillsCell, isTall } from "./show-plan.ts";

export type ReelProps = {
  shots: readonly ReelShot[];
  show: ReelShow;
  /** 整塊的寬÷高、有多寬。 */
  ratio: number;
  w: number;
  /** 念給看不到的人聽：「示範中心的照片」。 */
  label: string;
  /** 一打開先看到第一張（課程、系列：現在的橫式封面），之後才隨機。 */
  lead?: boolean;
  /** 按了一張：去哪一頁，或放大看第幾張；都不給就不能按。 */
  href?: string;
  onPress?: (i: number) => void;
  press?: string;
  /** 疊在一張上面的字。 */
  over?: (x: ReelShot, of: number) => ReactNode;
};
export function Reel({ shots, show, ratio, w, label, lead = false, href, onPress, press, over }: ReelProps) {
  // 內容一樣就照原本的播下去：背後重讀資料不會整組重來，所以只看「哪幾張、什麼形狀」有沒有變。
  const key = shots.map((x) => `${x.id}:${x.pic.ratio ?? ""}`).join();
  const pins = shots.flatMap((x, i) => (x.must ? [i] : [])).join();
  const next = useMemo(() => endless(key ? key.split(",").map((x) => Number(x.slice(x.lastIndexOf(":") + 1)) || undefined) : [], ratio, Math.random, lead ? 0 : undefined, new Set(pins ? pins.split(",").map(Number) : [])), [key, pins, ratio, lead]);
  return (
    <PhotoShow
      key={`${ratio}:${show.move}:${key}:${pins}`}
      next={next}
      ratio={ratio}
      seconds={shots.length > 1 ? show.sec : 0}
      move={show.move}
      label={label}
      render={(i, of, loaded) => {
        const x = shots[i];
        if (!x) return null;
        const inside = (
          <>
            <Shot x={x} w={Math.round(w / of)} whole={isWhole(x, show, of)} onLoad={loaded} />
            {over?.(x, of)}
          </>
        );
        if (!href && !onPress) return <View style={{ flex: 1 }}>{inside}</View>;
        return (
          <Press squeeze="none" label={press ?? `放大看：${[x.tag, x.on?.replaceAll("-", "/")].filter(Boolean).join("，") || "照片"}`} href={href} onPress={href ? undefined : () => onPress?.(i)} style={{ flex: 1 }}>
            {inside}
          </Press>
        );
      }}
    />
  );
}
/** 要不要整張放進去。 */
function isWhole(x: ReelShot, show: ReelShow, of: number): boolean {
  const r = x.pic.ratio;
  if (show.fill && isTall(r)) return !fillsCell(of);
  // 課程的橫式封面本來就裁好了（沒有寬高）；其他沒有寬高的不知道是直是橫，整張放才不會切到頭。
  return show.whole || (r ? isTall(r) : !x.id.endsWith("-cover"));
}
/** 整張放的：旁邊空的地方用同一張的模糊版墊著；填滿的對準偏上面，人的頭才不會被切掉。 */
function Shot({ x, w, whole, onLoad }: { x: ReelShot; w: number; whole: boolean; onLoad: () => void }) {
  if (!whole) return <Img {...fromPic(x.pic)} {...(x.pic.rect ? {} : { focus: "50% 28%" })} w={w} fill eager onRatio={onLoad} />;
  return (
    <>
      <View aria-hidden style={[{ position: "absolute", top: -14, right: -14, bottom: -14, left: -14 }, { filter: "blur(12px) brightness(0.62)" } as object]}>
        <Img src={x.pic.src} w={64} fill eager />
      </View>
      <Img src={x.pic.src} fit="contain" w={w} fill clear eager onRatio={onLoad} />
    </>
  );
}
