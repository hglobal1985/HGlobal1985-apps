/**
 * 一塊可以上下捲的地方：往下拉重新整理、回到最上面、長清單只畫附近的，都在這裡。整頁都捲的 Screen 已經包好了；
 * 只有左右兩欄各捲各的才自己放（外面用 `<Screen fill>`）。離開再回來停在原位的，只認畫面上第一塊、沒有被 inert 蓋住的。
 */
import { useState, type ReactNode, type RefObject } from "react";
import { ScrollView, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { BackToTop, wayOf } from "./back-to-top";
import { PullRefresh } from "./pull-refresh";
import { ScrollBox, useScrollBox } from "./scroll-box.ts";

export type PaneProps = {
  children: ReactNode;
  onRefresh?: (() => Promise<unknown>) | false;
  onScroll?: (y: number, left: number) => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** 這一塊看得到多高（要把東西剛好排進一個畫面時用）。 */
  onRoom?: (height: number) => void;
  /** 右下角有別的按鈕：「回到最上面」往上移一格。 */
  lift?: boolean;
};
export function Pane({ children, onRefresh = false, onScroll, onRoom, scrollRef, lift }: PaneProps) {
  const box = useScrollBox(scrollRef);
  const [way, setWay] = useState<ReturnType<typeof wayOf>>(null);
  return (
    <ScrollBox.Provider value={box}>
      <ScrollView
        ref={box.ref}
        {...({ dataSet: { scroll: "main" } } as object)}
        style={{ flex: 1 }}
        onLayout={onRoom ? (e) => onRoom(e.nativeEvent.layout.height) : undefined}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const { y } = e.nativeEvent.contentOffset;
          const left = e.nativeEvent.contentSize.height - e.nativeEvent.layoutMeasurement.height - y;
          box.tell(y, left);
          setWay(wayOf(y, left));
          onScroll?.(y, left);
        }}
      >
        {onRefresh ? <PullRefresh onRefresh={onRefresh} box={box.ref} /> : null}
        {children}
      </ScrollView>
      <BackToTop way={way} box={box.ref} lift={lift} />
    </ScrollBox.Provider>
  );
}
