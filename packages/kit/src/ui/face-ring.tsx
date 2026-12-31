/**
 * 進度大頭照（杜杜龍 2026-12-29）：一個圓圈看得出「這一堂是誰講的、我看到哪裡」。全站共用這一個，大小用 size 調。
 *   還沒看＝灰色外圈；看到一半＝外圈照進度變紅；看完＝綠色外圈＋打勾；還不能看＝灰色外圈＋鎖頭；可以播的中間疊播放鈕，正在播換成暫停。
 * 好幾個人一起上台：每秒換一位。只有一個人、他有好幾張照片：全站的頭像輪播會自己換（apps/app/src/shell/faces.web.tsx）。
 * 沒有照片用名字的第一個字；沒有人（people 是空的）就畫 icon。
 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { type Tint, video } from "../theme/tokens.ts";
import { Avatar } from "./avatar.tsx";
import { Icon, type IconName } from "./icon";
import { ProgressRing } from "./progress.tsx";
import { RING } from "./sizes.ts";
import { useTurn } from "./turn.ts";

export type RingState = {
  /** 看到哪裡 0～1。 */
  progress?: number;
  done?: boolean;
  /** 正在播。 */
  going?: boolean;
  locked?: boolean;
  /** 可以直接播：大頭照中間疊「播放」，正在播的疊「暫停」（杜杜龍 2026-12-31）。 */
  play?: boolean;
};
export type FaceRingProps = RingState & {
  people?: readonly { name: string; src: string | null }[] | undefined;
  /** 沒有人的時候畫的圖示；color 沒給就是主色。 */
  icon?: IconName;
  tint?: Tint | undefined;
  size?: number;
};

export function FaceRing({ people = [], icon = "play", tint: hue, size = RING.size, progress = 0, done, going, locked, play }: FaceRingProps) {
  const { c, sz, tint } = useTheme();
  const many = people.length > 1;
  const at = useTurn(many) % Math.max(1, people.length);
  const face = sz(size) - 2 * (RING.stroke + RING.gap);
  const small = size / RING.size;
  const badge = sz(RING.badge * small);
  // 照片上面看不出來的狀態放右下角；畫圖示的直接換圖示。
  const mark: [IconName, string] | null = locked ? ["lock-closed", c.textMuted] : going && !(play && people.length) ? ["pause", c.accent] : done ? ["checkmark", c.success] : null;
  return (
    <View>
      <ProgressRing value={done ? 1 : locked ? 0 : progress} size={size} stroke={RING.stroke} color={done ? c.success : c.accent}>
        {people.length ? (
          // 輪到誰、下一個是誰才畫：下一張先載好，換的時候不會閃。好幾個人的，頭像輪播只在他沒輪到時換照片（data-turn）。
          <View {...({ dataSet: many ? { turn: "" } : {} } as object)} style={{ width: face, height: face }}>
            {people.map((p, i) =>
              i === at || (many && i === (at + 1) % people.length) ? (
                <View key={`${i}-${p.name}`} aria-hidden={i !== at} style={[{ position: "absolute", inset: 0, opacity: i === at ? 1 : 0 }, { transitionProperty: "opacity", transitionDuration: "250ms" } as object]}>
                  <Avatar name={p.name} src={p.src} size={face} fixed />
                </View>
              ) : null,
            )}
          </View>
        ) : (
          <Icon name={mark?.[0] ?? icon} size={22 * small} color={locked ? c.textMuted : done ? c.success : hue && !going ? tint(hue) : c.accentText} />
        )}
      </ProgressRing>
      {people.length && play ? (
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <View style={{ width: sz(RING.play * small), height: sz(RING.play * small), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: going ? c.accent : video.cover }}>
            <Icon name={going ? "pause" : "play"} size={RING.play * small * 0.6} color={c.textOnAccent} />
          </View>
        </View>
      ) : null}
      {people.length && mark ? (
        <View style={{ position: "absolute", right: -2, bottom: -2, width: badge, height: badge, borderRadius: badge, alignItems: "center", justifyContent: "center", backgroundColor: mark[1], borderWidth: 2, borderColor: c.surface }}>
          <Icon name={mark[0]} size={(badge - 4) * 0.68} fixed color={c.textOnAccent} />
        </View>
      ) : null}
    </View>
  );
}
