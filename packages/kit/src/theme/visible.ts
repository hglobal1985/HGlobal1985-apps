/** 現在真的看得到的範圍（手機 App 版）。網頁版是 visible.web.ts。 */
import { useEffect, useState } from "react";
import { Keyboard, useWindowDimensions } from "react-native";

export type Visible = { height: number; bottom: number; typing: boolean };
export function useVisible(): Visible {
  const { height } = useWindowDimensions();
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", (e) => setBottom(e.endCoordinates.height));
    const b = Keyboard.addListener("keyboardDidHide", () => setBottom(0));
    return () => (a.remove(), b.remove());
  }, []);
  return { height: height - bottom, bottom, typing: bottom > 0 };
}
