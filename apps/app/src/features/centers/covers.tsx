/**
 * 中心最上面的封面（杜杜龍 2027-01-01）：這個中心每一本相簿的照片和 EDM 混在一起，徹底隨機、一直播。直式的一次三張並排；左下角是活動名稱和日期。
 * 中心頁裡點了放大，找課裡打開的那一格點了直接進中心頁（href）。放什麼、幾秒換、怎麼換在後台，每個中心也可以改自己的（reel-sheet.tsx）。怎麼換、怎麼排和課程、系列的封面共用 reel.tsx。
 */
import { useState } from "react";
import { View } from "react-native";
import { TextCover } from "@kit/content";
import { Img, type MenuItem, Text } from "@kit/ui";
import type { CenterPage, ReelShot } from "@shared/walk/center.ts";
import { PhotoViewer, viewShot } from "../albums/wall.tsx";
import type { ViewShot } from "../albums/viewer.tsx";
import { Reel } from "./reel.tsx";

type Props = { d: CenterPage; /** 有多寬可以用。 */ w: number; /** 手機上整塊的寬÷高。 */ ratio: number; /** 點了去哪一頁；不給就是放大看。 */ href?: string; /** 放大以後「⋯」多放的（管理的人：不放進封面）。 */ more?: (s: ViewShot) => MenuItem[] };
const dayText = (x: ReelShot): string => x.on?.replaceAll("-", "/") ?? "";

export function Covers({ d, w, ratio, href, more }: Props) {
  const [zoom, setZoom] = useState<number | null>(null);
  const shots = d.reel;
  // 寬的螢幕不要高到把下面的課表擠出畫面。
  const box = w >= 1000 ? 4 : w >= 640 ? 3 : ratio;
  const { show } = d;
  const replays = new Map(d.posters.flatMap((p) => (p.replay ? [[p.id, p.replay.path] as const] : [])));
  if (!shots.length) return <Img src={null} ratio={box} w={w} fallback={<TextCover title={d.name} w={w} h={w / box} />} />;
  return (
    <>
      <Reel shots={shots} show={show} ratio={box} w={w} label={`${d.name}的照片`} href={href} press={href ? `打開「${d.name}」` : undefined} onPress={setZoom} over={(x, of) => (show.text && (x.tag || x.on) ? <Caption x={x} small={of > 1 && w < 640} /> : null)} />
      {zoom === null ? null : <PhotoViewer shots={shots.map((x) => viewShot({ ...x, replay: replays.get(x.id) }, w))} start={zoom} more={more} onClose={() => setZoom(null)} />}
    </>
  );
}
function Caption({ x, small }: { x: ReelShot; small: boolean }) {
  const look = { color: "white", textShadow: "0px 1px 3px rgba(0,0,0,0.85), 0px 0px 8px rgba(0,0,0,0.5)" } as object;
  const size = small ? 10 : 12;
  return (
    <View style={{ position: "absolute", left: small ? 5 : 10, right: 5, bottom: small ? 4 : 7, pointerEvents: "none" }}>
      {x.tag ? (
        <Text fixed="label" bold lines={1} style={[{ fontSize: size, lineHeight: size * 1.35 }, look]}>
          {x.tag}
        </Text>
      ) : null}
      {x.on ? (
        <Text fixed="label" lines={1} style={[{ fontSize: size - 0.5, lineHeight: size * 1.3, opacity: 0.92 }, look]}>
          {dayText(x)}
        </Text>
      ) : null}
    </View>
  );
}
