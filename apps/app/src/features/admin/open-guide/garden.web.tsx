/** 引導頁本身：和 LINE 裡看到的是同一支程式（apps/app/stage/guide），用到才下載。 */
import { useEffect, useRef, useState } from "react";
import { View, type HostInstance } from "react-native";
import { Loading } from "@kit/ui";
import { guideOf } from "../../../../../../packages/skins/guides.ts";

export function Garden({ garden, look }: { garden: string; look: "light" | "dark" }) {
  const box = useRef<HostInstance>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let live = true;
    void Promise.all([import("../../../../stage/guide/guide.ts"), guideOf(garden)]).then(([{ mountGuide }, skin]) => {
      if (!live) return;
      setReady(true);
      stop = mountGuide(box.current as unknown as HTMLElement, { look, demo: true, ...(skin ? { skin } : { garden }) });
    });
    return () => {
      live = false;
      stop?.();
    };
  }, [garden, look]);
  return (
    <View style={{ flex: 1, transform: [{ translateY: 0 }] }}>
      <View ref={box} style={{ flex: 1 }} />
      {ready ? null : (
        <View style={{ position: "absolute", inset: 0 }}>
          <Loading />
        </View>
      )}
    </View>
  );
}
