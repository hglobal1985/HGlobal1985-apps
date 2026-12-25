/**
 * 面板裡「只有清單會捲、上面的標題和搜尋框不動」時用它包清單。打開時自動捲到目前選的那一個。
 * 整個面板一起捲就不用它（BottomSheet 本來就會捲）。
 */
import { useEffect, useRef, type ReactNode } from "react";
import { ScrollView, type ScrollViewInstance } from "react-native";
import { isWeb } from "../theme/device";
import { useTheme } from "../theme/theme.tsx";
import { useVisible } from "../theme/visible";

export function SheetScroll({ children, gap = 0 }: { children: ReactNode; gap?: number }) {
  const { sp } = useTheme();
  const { height } = useVisible();
  const box = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (!isWeb) return;
    const node = box.current as unknown as HTMLElement | null;
    const on = node?.querySelector?.('[aria-selected="true"],[aria-checked="true"]') as HTMLElement | null | undefined;
    if (node && on) node.scrollTop = Math.max(0, on.offsetTop - node.clientHeight / 2 + on.offsetHeight / 2);
  }, []);
  return (
    <ScrollView ref={box} {...({ dataSet: { scroll: "sheet" } } as object)} style={{ maxHeight: Math.round(height * 0.62), flexGrow: 0 }} contentContainerStyle={{ gap: sp(gap) }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}
