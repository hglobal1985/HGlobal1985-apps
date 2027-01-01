/**
 * 太長的設定頁自己收起來（杜杜龍 2027-01-01）：一個畫面放不下的，每一塊一打開都只留標題，按了才展開；放得下的照常全部攤開。
 *   <AutoFold><FormBlock title="名稱">…</FormBlock><FormBlock title="封面">…</FormBlock></AutoFold>
 * 後台每一頁（AdminScreen）都有包，用 FormBlock 寫的設定不用另外處理；自己畫標題的用 useAutoFold()。
 */
import { createContext, type ReactNode, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { overflows } from "./overflows";

type Auto = { long: boolean; join: () => () => void };
const Ctx = createContext<Auto | null>(null);
/** 至少要有幾塊才收：只有一塊的，收起來只是多按一下。 */
const MIN = 2;
export function AutoFold({ gap, children }: { /** 塊和塊中間的距離（裡面不是直接排在頁面上的才要給）。 */ gap?: number; children: ReactNode }) {
  const box = useRef<HostInstance>(null);
  const n = useRef(0);
  const used = useRef(false);
  const [long, setLong] = useState(false);
  // 資料到了、多了一塊就再量一次；他已經開始用了就不要再動，正在填的那一塊不可以忽然收起來。
  const check = useCallback(() => void (!used.current && n.current >= MIN && overflows(box.current) && setLong(true)), []);
  const value = useMemo<Auto>(() => ({
    long,
    join: () => {
      n.current++;
      queueMicrotask(check);
      return () => void n.current--;
    },
  }), [long, check]);
  const touch = { onPointerDownCapture: () => void (used.current = true), onKeyDownCapture: () => void (used.current = true) } as object;
  return (
    <Ctx.Provider value={value}>
      <View ref={box} onLayout={check} {...touch} style={gap === undefined ? ({ display: "contents" } as object) : { gap }}>
        {children}
      </View>
    </Ctx.Provider>
  );
}
/** 已經在一塊可以收合的裡面：裡面的小塊不再各自收一層，打開就全部看得到。 */
export const AutoFoldOff = ({ children }: { children: ReactNode }) => <Ctx.Provider value={null}>{children}</Ctx.Provider>;
/** 這一塊要不要先收起來。titled＝有標題（沒有標題的收起來就不知道是什麼，一直攤開）。 */
export function useAutoFold(titled: boolean): boolean {
  const auto = useContext(Ctx);
  const join = auto?.join;
  useLayoutEffect(() => (titled && join ? join() : undefined), [titled, join]);
  return titled && !!auto?.long;
}
