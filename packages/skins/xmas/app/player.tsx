/** 播放器外框：進度條是聖誕紅、小瓢蟲戴聖誕帽，停著的時候大按鈕外面有一圈花圈。開始播就全部收起來，不擋畫面。 */
import { PlayerView } from "../../../kit/src/skin/classic/player.tsx";
import { PLAY_SIZE, type PlayerFrameProps } from "../../../kit/src/skin/types.ts";
import { Wreath } from "./wreath.tsx";

export default function Player(p: PlayerFrameProps) {
  return <PlayerView {...p} fill="#E5484F" wreath={<Wreath size={PLAY_SIZE + 46} around={PLAY_SIZE} />} />;
}
