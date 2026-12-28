/** 「問 AI」名單上一列的工具（左右滑、長按、「⋯」）：釘選。按了就生效，五秒內可以復原。 */
import { api, errorText } from "@kit/data";
import { flashText, SlideTools, undoBar } from "@kit/ui";
import { AI_PIN_MAX, type AskTalk } from "@shared/asks.ts";

export function PinTool({ x, full, done, close }: { x: AskTalk; /** 已經釘滿了。 */ full: boolean; /** 存好了，名單重讀。 */ done: () => void; close: () => void }) {
  const send = async (on: boolean) => {
    await api("PUT", `/ask/pin/${encodeURIComponent(x.id)}`, { on });
    done();
  };
  const press = async () => {
    const on = !x.pin;
    close();
    try {
      await send(on);
      undoBar(on ? `已釘選 AI ${x.face.name}` : `已取消釘選 AI ${x.face.name}`, () => send(!on));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return <SlideTools acts={[{ key: "pin", label: "釘選", icon: x.pin ? "pin" : "pin-outline", on: !!x.pin, why: full && !x.pin ? `最多釘選 ${AI_PIN_MAX} 位，請先取消一位` : undefined, onPress: () => void press() }]} />;
}
