/** 主畫面：小樹種在放煙火的夜裡，最上面是可以玩的台北跨年夜。其他的位置、內容、功能和經典校園一樣。 */
import { HomeView } from "../../../kit/src/skin/classic/home.tsx";
import type { HomeProps } from "../../../kit/src/skin/types.ts";
import { Night } from "./night.tsx";
import { Sky } from "./sky.tsx";

export default function Home(p: HomeProps) {
  return <HomeView {...p} scene={<Sky />} ink="#FFFFFF" cover={<Night />} />;
}
