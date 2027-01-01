/** 播放器外框：進度條是煙火的金色，停著的時候大按鈕外面有一圈慢慢轉的火花。開始播就全部收起來，不擋畫面。 */
import { PlayerView } from "../../../kit/src/skin/classic/player.tsx";
import { PLAY_SIZE, type PlayerFrameProps } from "../../../kit/src/skin/types.ts";
import { Halo } from "./halo.tsx";

export default function Player(p: PlayerFrameProps) {
  return <PlayerView {...p} fill="#FFC94D" wreath={<Halo size={PLAY_SIZE + 50} around={PLAY_SIZE} />} />;
}
