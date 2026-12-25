/** 小瓢蟲（手機 App 版：先用系統的小圈圈）。網頁版是 ladybug.web.tsx。 */
import { useTheme } from "../theme/theme.tsx";
import { Icon } from "./icon";
import { Spinner } from "./spinner";

/** still＝停著不飛（進度條的把手）。 */
export function Ladybug({ size = 44, still }: { size?: number; still?: boolean }) {
  const { c } = useTheme();
  if (still) return <Icon name="bug" size={size * 0.8} color={c.dangerFill} fixed />;
  return <Spinner size={size * 0.7} color={c.accent} />;
}
