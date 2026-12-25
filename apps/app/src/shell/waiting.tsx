/** 頁面的程式還在下載時畫的：先只有底色，過 0.15 秒還沒好才出現瓢蟲（多半根本不會看到）。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Loading } from "@kit/ui";
import { loadingPages } from "./slots.ts";

export function Waiting() {
  const { c } = useTheme();
  const [late, setLate] = useState(false);
  useEffect(() => {
    loadingPages.set((n) => n + 1);
    const t = setTimeout(() => setLate(true), 150);
    return () => {
      clearTimeout(t);
      loadingPages.set((n) => n - 1);
    };
  }, []);
  return <View style={{ flex: 1, backgroundColor: c.background }}>{late ? <Loading /> : null}</View>;
}
