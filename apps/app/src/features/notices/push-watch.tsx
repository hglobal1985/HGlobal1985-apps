/**
 * 每一頁都在跑的手機通知小程式：登記壞了自己修、登出後不再收、從主畫面圖示第一次打開時問一次要不要開。
 * 每一台只自動問一次（杜杜龍 2026-12-15）；本來有開、被手機弄丟了修不好的，再問一次（2026-12-23）；自己關掉的人不再問。
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSession } from "@kit/session";
import { fromHomeIcon } from "@kit/session/old";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, flashText, Icon, Text, useSheetDismiss } from "@kit/ui";
import { detachPush, healPush, onBack, pushState, pushTurnedOff } from "./push";
import { usePush } from "./use-push.ts";

/** 名字沿用舊網站的：問過的人換到新網站不會再被問一次。 */
const ASKED = "first-open-push:asked";
const LOST = "first-open-push:lost";
export function PushWatch() {
  const { state, viewer, viewAs } = useSession();
  const who = viewAs ? "" : (viewer?.id ?? "");
  const was = useRef("");
  const [ask, setAsk] = useState<"first" | "lost" | null>(null);
  useEffect(() => {
    if (!who) return;
    was.current = who;
    let live = true;
    const open = (kind: "first" | "lost") => {
      if (!live) return;
      // 這一次就算問過了，兩種不會都跳。
      kv.set(ASKED, String(Date.now()));
      if (kind === "lost") kv.set(LOST, String(Date.now()));
      setAsk(kind);
    };
    const look = async () => {
      const r = await healPush(who);
      if (pushTurnedOff()) return;
      if (r === "lost" && !kv.get(LOST)) return open("lost");
      if (r === "none" && fromHomeIcon() && !kv.get(ASKED) && (await pushState(who)) === "off") open("first");
    };
    void look().catch(() => undefined);
    const stop = onBack(() => void healPush(who));
    return () => {
      live = false;
      stop();
    };
  }, [who]);
  useEffect(() => {
    if (state !== "guest" || viewAs || !was.current) return;
    was.current = "";
    void detachPush();
  }, [state, viewAs]);
  return ask ? (
    <BottomSheet onClose={() => setAsk(null)} closeLabel="以後再說">
      <Ask lost={ask === "lost"} />
    </BottomSheet>
  ) : null;
}
function Ask({ lost }: { lost: boolean }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  const { busy, turn } = usePush();
  const open = async () => {
    if (await turn(true)) close(() => flashText("已經打開手機通知", "good"));
  };
  return (
    <View style={{ gap: sp(14), alignItems: "center" }}>
      <View style={{ width: sz(72), height: sz(72), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
        <Icon name="notifications" size={40} color={c.accentText} />
      </View>
      <Text variant="title" center>
        {lost ? "重新打開手機通知" : "打開手機通知"}
      </Text>
      <Text center>{lost ? "這台手機的通知停了，按一下就能繼續收到。" : "聊天訊息、報名結果、留言回覆，第一時間就知道。"}</Text>
      <Button fullWidth icon="notifications-outline" label="打開通知" loading={busy} onPress={() => void open()} />
    </View>
  );
}
