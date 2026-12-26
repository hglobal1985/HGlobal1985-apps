/** 聊天室訊息後面的背景：過節的佈景才有，平常只有底色。 */
import { useTheme } from "@kit/theme";
import { Trim } from "@kit/ui/trim.tsx";

export function Backdrop() {
  const Back = useTheme().look.trim?.chat.back;
  return Back ? (
    <Trim>
      <Back />
    </Trim>
  ) : null;
}
