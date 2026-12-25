/** 小樹苗（手機 App 版：先用系統的小圈圈）。網頁版是 sapling.web.tsx。 */
import { useTheme } from "../theme/theme.tsx";
import { Spinner } from "./spinner";

export function Sapling({ size = 150 }: { size?: number }) {
  const { c } = useTheme();
  return <Spinner size={size * 0.35} color={c.accent} />;
}
