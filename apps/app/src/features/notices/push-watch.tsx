/**
 * 每一頁都在跑的手機通知小程式：登記壞了自己修、登出後不再收、還沒打開的那一台問一次要不要開。
 * 每一台只自動問一次（什麼時候問、問誰看 push-when.ts）；本來有開、被手機弄丟了修不好的，再問一次（2026-12-23）。
 */
import { usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useHushed, useVoice } from "@kit/feel";
import { layers } from "@kit/layers";
import { useSession } from "@kit/session";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, flashText, Icon, lazyPart, Text, useSheetDismiss } from "@kit/ui";
import { useCanInstall } from "@/shell/install/state";
import { detachPush, healPush, howToUnblock, inOtherApp, onBack, PUSH_SAY, pushState, pushTurnedOff } from "./push";
import { AGAIN, LOST, markAsked, snooze } from "./push-again.ts";
import { askHere, askWhich, type AskKind } from "./push-when.ts";
import { usePush } from "./use-push.ts";

const Steps = lazyPart(() => import("@/shell/install/steps.tsx"));
/** 換到這一頁以後，等畫面安定下來才問。 */
const CALM = 1500;
export function PushWatch() {
  const { state, viewer, viewAs } = useSession();
  const who = viewAs ? "" : (viewer?.id ?? "");
  const was = useRef("");
  /** 該問、還沒遇到適合的畫面。 */
  const [want, setWant] = useState<AskKind | null>(null);
  const [ask, setAsk] = useState<AskKind | null>(null);
  const [teach, setTeach] = useState(false);
  useEffect(() => {
    if (!who) return;
    was.current = who;
    let live = true;
    const look = async () => {
      const heal = await healPush(who);
      const now = await pushState(who);
      // 已經開著的這一台算問過了：他以後自己關掉，就不會又跳出來問。
      if (now === "on") return kv.get(AGAIN) ? undefined : markAsked();
      const kind = askWhich({ heal, state: now, turnedOff: pushTurnedOff(), askedLost: !!kv.get(LOST), asked: !!kv.get(AGAIN), inApp: inOtherApp() });
      if (live) setWant(kind);
    };
    void look().catch(() => undefined);
    const stop = onBack(() => void healPush(who));
    return () => {
      live = false;
      setWant(null);
      stop();
    };
  }, [who]);
  useEffect(() => {
    if (state !== "guest" || viewAs || !was.current) return;
    was.current = "";
    void detachPush();
  }, [state, viewAs]);

  const path = usePathname();
  const voice = useVoice();
  const hushed = useHushed();
  const fine = !!want && askHere(path) && !voice && !hushed;
  useEffect(() => {
    if (!fine || !want) return;
    let t: ReturnType<typeof setTimeout>;
    const look = () => {
      // 正開著別的面板：等他關掉。
      if (layers.size) {
        t = setTimeout(look, CALM);
        return;
      }
      setWant(null);
      // 等的時候他自己在設定打開、關掉過了：不用問。
      if (want === "again" && kv.get(AGAIN)) return;
      markAsked(want);
      setAsk(want);
    };
    t = setTimeout(look, CALM);
    return () => clearTimeout(t);
  }, [fine, want]);
  const done = useRef(false);
  return (
    <>
      {ask ? (
        <BottomSheet
          onClose={() => {
            if (!done.current) snooze();
            setAsk(null);
          }}
          closeLabel="先不要"
        >
          <Ask lost={ask === "lost"} onDone={() => (done.current = true)} onTeach={() => setTeach(true)} />
        </BottomSheet>
      ) : null}
      {teach ? <Steps onClose={() => setTeach(false)} /> : null}
    </>
  );
}
function Ask({ lost, onDone, onTeach }: { lost: boolean; onDone: () => void; onTeach: () => void }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  const { state, busy, turn } = usePush();
  const can = useCanInstall();
  const open = async () => {
    if (!(await turn(true))) return;
    onDone();
    close(() => flashText("已經打開手機通知", "good"));
  };
  const [title, say] =
    state === "denied"
      ? ["手機通知被擋住了", "之前選過「不允許」，要請你自己打開，照著按就可以："]
      : state === "ios-needs-install"
        ? ["放到主畫面，就能收到通知", can ? PUSH_SAY["ios-needs-install"] : "請從主畫面的圖示打開行動大學，就可以打開通知。"]
        : lost
          ? ["重新打開手機通知", "這台手機的通知停了，按一下就能繼續收到。"]
          : ["打開手機通知", "聊天訊息、報名結果、留言回覆，第一時間就知道。"];
  return (
    <View style={{ gap: sp(14), alignItems: "center" }}>
      <View style={{ width: sz(72), height: sz(72), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
        <Icon name={state === "denied" ? "notifications-off" : "notifications"} size={40} color={c.accentText} />
      </View>
      <Text variant="title" center>
        {title}
      </Text>
      <Text center>{say}</Text>
      {state === "denied" ? (
        <View style={{ alignSelf: "stretch", gap: sp(8), borderRadius: 14, padding: sp(14), backgroundColor: c.surfaceMuted }}>
          {howToUnblock().map((x, i) => (
            <Text key={x}>
              {i + 1}. {x}
            </Text>
          ))}
          <Text variant="callout" tone="muted">
            改好再回到這裡，就可以按「打開通知」。
          </Text>
        </View>
      ) : state === "ios-needs-install" ? (
        can ? <Button fullWidth icon="phone-portrait-outline" label="看怎麼放到主畫面" onPress={() => close(onTeach)} /> : null
      ) : state === "on" ? (
        <Button fullWidth icon="checkmark" label="已經打開了" onPress={() => (onDone(), close())} />
      ) : (
        <Button fullWidth icon="notifications-outline" label="打開通知" loading={busy} onPress={() => void open()} />
      )}
    </View>
  );
}
