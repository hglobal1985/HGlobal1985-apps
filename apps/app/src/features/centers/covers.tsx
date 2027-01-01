/**
 * 中心最上面的封面（杜杜龍 2027-01-01）：這個中心每一本相簿的照片和 EDM 混在一起，徹底隨機、一直播。直式的一次三張並排、整張看得到；左下角是活動名稱和日期。
 * 中心頁裡點了放大，找課裡打開的那一格點了直接進中心頁（href）。放什麼、幾秒換、怎麼換在後台，每個中心也可以改自己的（reel-sheet.tsx）。
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { TextCover } from "@kit/content";
import { fromPic, Img, type MenuItem, PhotoShow, Press, Text } from "@kit/ui";
import type { CenterPage, ReelShot } from "@shared/walk/center.ts";
import { PhotoViewer, viewShot } from "../albums/wall.tsx";
import type { ViewShot } from "../albums/viewer.tsx";
import { endless, isTall } from "./show-plan.ts";

type Props = { d: CenterPage; /** 有多寬可以用。 */ w: number; /** 手機上整塊的寬÷高。 */ ratio: number; /** 點了去哪一頁；不給就是放大看。 */ href?: string; /** 放大以後「⋯」多放的（管理的人：不放進封面）。 */ more?: (s: ViewShot) => MenuItem[] };
const dayText = (x: ReelShot): string => x.on?.replaceAll("-", "/") ?? "";

export function Covers({ d, w, ratio, href, more }: Props) {
  const [zoom, setZoom] = useState<number | null>(null);
  const shots = d.reel;
  // 寬的螢幕不要高到把下面的課表擠出畫面。
  const box = w >= 1000 ? 4 : w >= 640 ? 3 : ratio;
  // 內容一樣就照原本的播下去：背後重讀資料不會整組重來，所以只看「哪幾張、什麼形狀」有沒有變。
  const key = shots.map((x) => `${x.id}:${x.pic.ratio ?? ""}`).join();
  const next = useMemo(() => endless(key ? key.split(",").map((x) => Number(x.slice(x.lastIndexOf(":") + 1)) || undefined) : [], box), [key, box]);
  const { show } = d;
  if (!shots.length) return <Img src={null} ratio={box} w={w} fallback={<TextCover title={d.name} w={w} h={w / box} />} />;
  return (
    <>
      <PhotoShow
        key={`${box}:${show.move}:${key}`}
        next={next}
        ratio={box}
        seconds={shots.length > 1 ? show.sec : 0}
        move={show.move}
        label={`${d.name}的照片`}
        render={(i, of, loaded) => {
          const x = shots[i];
          if (!x) return null;
          const name = [x.tag, dayText(x)].filter(Boolean).join("，");
          return (
            <Press squeeze="none" label={href ? `打開「${d.name}」` : `放大看：${name || "照片"}`} href={href} onPress={href ? undefined : () => setZoom(i)} style={{ flex: 1 }}>
              <Shot x={x} w={Math.round(w / of)} whole={show.whole || !x.pic.ratio || isTall(x.pic.ratio)} onLoad={loaded} />
              {show.text && (x.tag || x.on) ? <Caption x={x} small={of > 1 && w < 640} /> : null}
            </Press>
          );
        }}
      />
      {zoom === null ? null : <PhotoViewer shots={shots.map((x) => viewShot(x, w))} start={zoom} more={more} onClose={() => setZoom(null)} />}
    </>
  );
}
/** 一張：直的整張放進去，旁邊空的地方用同一張的模糊版墊著；橫的填滿，對準偏上面，人的頭才不會被切掉。 */
function Shot({ x, w, whole, onLoad }: { x: ReelShot; w: number; whole: boolean; onLoad: () => void }) {
  if (!whole) return <Img {...fromPic(x.pic)} focus="50% 28%" w={w} fill eager onRatio={onLoad} />;
  return (
    <>
      <View aria-hidden style={[{ position: "absolute", top: -14, right: -14, bottom: -14, left: -14 }, { filter: "blur(12px) brightness(0.62)" } as object]}>
        <Img src={x.pic.src} w={64} fill eager />
      </View>
      <Img src={x.pic.src} fit="contain" w={w} fill clear eager onRatio={onLoad} />
    </>
  );
}
function Caption({ x, small }: { x: ReelShot; small: boolean }) {
  const look = { color: "white", textShadow: "0px 1px 3px rgba(0,0,0,0.85), 0px 0px 8px rgba(0,0,0,0.5)" } as object;
  const size = small ? 10 : 12;
  return (
    <View style={{ position: "absolute", left: small ? 5 : 10, right: 5, bottom: small ? 4 : 7, pointerEvents: "none" }}>
      {x.tag ? (
        <Text fixed bold lines={1} style={[{ fontSize: size, lineHeight: size * 1.35 }, look]}>
          {x.tag}
        </Text>
      ) : null}
      {x.on ? (
        <Text fixed lines={1} style={[{ fontSize: size - 0.5, lineHeight: size * 1.3, opacity: 0.92 }, look]}>
          {dayText(x)}
        </Text>
      ) : null}
    </View>
  );
}
