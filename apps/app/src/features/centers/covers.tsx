/**
 * 中心最上面的照片輪播：這個中心相簿裡的每一張（海報不算），每次打開 App 重新打散；中心頁裡點了放大，找課裡打開的那一格點了直接進中心頁（href，杜杜龍 2026-12-30）。寬的螢幕一次並排兩三張，才不會把人的頭裁掉。
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { TextCover } from "@kit/content";
import { fromPic, Img, Press, Slides } from "@kit/ui";
import type { CenterPage } from "@shared/walk/center.ts";
import { PhotoViewer, viewShot } from "../albums/wall.tsx";

/** 同一次打開 App，同一個中心都是同一個順序（返回不會跳）；下次打開就不一樣。 */
const DICE = Math.floor(Math.random() * 2 ** 31);
function mixed<T>(list: readonly T[]): T[] {
  const out = [...list];
  let n = DICE;
  for (let i = out.length - 1; i > 0; i--) {
    n = (Math.imul(n, 48271) >>> 0) % 2147483647;
    const j = n % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
export function Covers({ d, w, ratio, href }: { d: CenterPage; /** 有多寬可以用。 */ w: number; /** 一張照片的寬÷高。 */ ratio: number; /** 點了去哪一頁；不給就是放大看。 */ href?: string }) {
  const [zoom, setZoom] = useState<number | null>(null);
  const shots = useMemo(() => mixed(d.reel), [d.reel]);
  const per = Math.max(1, Math.min(shots.length, w >= 1000 ? 3 : w >= 640 ? 2 : 1));
  // 只有一張、又很寬的：不要高到把下面的課表擠出畫面。
  const shape = per > 1 ? per * ratio : w >= 640 ? 3 : ratio;
  if (!shots.length) return <Img src={null} ratio={shape} w={w} fallback={<TextCover title={d.name} w={w} h={w / shape} />} />;
  return (
    <>
      <Slides
        count={Math.ceil(shots.length / per)}
        ratio={shape}
        seconds={d.photoSec}
        label={`${d.name}的照片`}
        render={(page) => (
          <View style={{ flex: 1, flexDirection: "row", gap: 3 }}>
            {Array.from({ length: per }, (_, k) => {
              // 最後一頁不夠排滿的，接著從第一張補。
              const i = (page * per + k) % shots.length;
              return (
                <Press key={k} squeeze="none" label={href ? `打開「${d.name}」` : "放大看"} href={href} onPress={href ? undefined : () => setZoom(i)} style={{ flex: 1 }}>
                  <Img {...fromPic(shots[i]!.pic)} w={Math.round(w / per)} fill eager={page === 0} />
                </Press>
              );
            })}
          </View>
        )}
      />
      {zoom === null ? null : <PhotoViewer shots={shots.map((x) => viewShot(x, w / per))} start={zoom} onClose={() => setZoom(null)} />}
    </>
  );
}
