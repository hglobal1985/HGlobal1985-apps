/** 主畫面：小樹種在掛燈籠的年夜裡，最上面是可以玩的年街。其他的位置、內容、功能和經典校園一樣。 */
import { HomeView } from "../../../kit/src/skin/classic/home.tsx";
import type { HomeProps } from "../../../kit/src/skin/types.ts";
import { Sky } from "./sky.tsx";
import { Street } from "./street.tsx";

export default function Home(p: HomeProps) {
  return <HomeView {...p} scene={<Sky />} ink="#FFFFFF" cover={<Street />} />;
}
