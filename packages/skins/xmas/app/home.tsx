/** 主畫面：小樹種在雪夜裡，最上面一座可以玩的耶誕小鎮。其他的位置、內容、功能和經典校園一樣。 */
import { HomeView } from "../../../kit/src/skin/classic/home.tsx";
import type { HomeProps } from "../../../kit/src/skin/types.ts";
import { Sky } from "./sky.tsx";
import { Town } from "./town.tsx";

export default function Home(p: HomeProps) {
  return <HomeView {...p} scene={<Sky lights santa hills moon />} ink="#FFFFFF" cover={<Town />} />;
}
