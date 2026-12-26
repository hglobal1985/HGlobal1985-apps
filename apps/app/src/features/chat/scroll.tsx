/** 聊天訊息的捲動區（手機 App 版）：停在最下面時跟著新訊息走。網頁版見 scroll.web.tsx。 */
import { useImperativeHandle, useRef } from "react";
import { ScrollView, type ScrollViewInstance } from "react-native";
import type { ScrollerProps } from "./scroll-types.ts";

export function Scroller({ ref, children, onTop, onAway, label }: ScrollerProps) {
  const box = useRef<ScrollViewInstance>(null);
  const end = useRef(true);
  useImperativeHandle(ref, () => ({
    toEnd: (smooth) => box.current?.scrollToEnd({ animated: !!smooth }),
    toRow: () => false,
  }));
  return (
    <ScrollView
      ref={box}
      aria-label={label}
      style={{ flex: 1 }}
      contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end", paddingVertical: 12 }}
      keyboardShouldPersistTaps="handled"
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      scrollEventThrottle={64}
      onContentSizeChange={() => end.current && box.current?.scrollToEnd({ animated: false })}
      onScroll={({ nativeEvent: e }) => {
        const near = e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y < 80;
        if (near !== end.current) onAway(!(end.current = near));
        if (e.contentOffset.y < 900) onTop();
      }}
    >
      {children}
    </ScrollView>
  );
}
