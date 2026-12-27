/** 從手機選原始影片、只把聲音傳上去：「逐字稿」的一支、「YouTube 聲音」拿不到的那幾支都用這一份。 */
import { useState } from "react";
import { View } from "react-native";
import { errorText } from "@kit/data";
import { flashText, pickFiles, ProgressBar, SheetRow, Text } from "@kit/ui";

/** 用到才下載：取出聲音那一段程式不小。 */
const giveIt = async (...a: Parameters<typeof import("./give-sound").giveSound>): Promise<void> => (await import("./give-sound")).giveSound(...a);

/** sent＝傳到幾成；沒有在傳是 null。 */
export function useGive(src: string, onDone: () => void): { sent: number | null; row: React.ReactNode } {
  const [sent, setSent] = useState<number | null>(null);
  const give = async () => {
    const [f] = await pickFiles({ accept: "video/*,audio/*" });
    if (!f) return;
    setSent(0);
    try {
      await giveIt(src, f, setSent);
      flashText("聲音收到了，馬上開始轉");
      onDone();
    } catch (e) {
      flashText(errorText(e), "bad");
      setSent(null);
    }
    f.forget();
  };
  return { sent, row: <SheetRow icon="ph-device-mobile-bold" title="從手機選這支影片，只傳聲音" subtitle="YouTube 拿不到聲音時用；影片不會上傳" onPress={() => void give()} /> };
}
export function Giving({ sent }: { sent: number }) {
  return (
    <View style={{ gap: 8 }}>
      <Text>{sent < 0.3 ? "正在取出聲音，先不要關掉這一頁" : `正在上傳聲音 ${Math.round(sent * 100)}%`}</Text>
      <ProgressBar value={sent} label="上傳進度" />
    </View>
  );
}
