/** 「被擋下來了，這樣解決」：原因、1、2、3 步驟、帶他過去的按鈕。 */
import { blockedNow, type Stuck } from "./blocked.ts";
import { BottomSheet, useSheetDismiss } from "./bottom-sheet.tsx";
import { Button } from "./button.tsx";
import { Steps } from "./steps.tsx";
import { takeWay } from "./take-way.ts";

export function BlockedSheet() {
  const now = blockedNow.use();
  return now ? (
    <BottomSheet title={now.title} onClose={() => blockedNow.set(null)} closeLabel="先不要">
      <Body now={now} />
    </BottomSheet>
  ) : null;
}
function Body({ now }: { now: Stuck }) {
  const close = useSheetDismiss();
  return (
    <>
      <Steps list={now.steps} />
      <Button fullWidth label={now.act.label} onPress={() => close(() => takeWay(now))} />
    </>
  );
}
