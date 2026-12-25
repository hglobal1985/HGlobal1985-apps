/** 小瓢蟲（手機 App 版：先用系統的小圈圈）。網頁版是 ladybug.web.tsx。 */
import { useTheme } from "../theme/theme.tsx";
import { Spinner } from "./spinner";

export function Ladybug({ size = 44 }: { size?: number }) {
  const { c } = useTheme();
  return <Spinner size={size * 0.7} color={c.accent} />;
}
