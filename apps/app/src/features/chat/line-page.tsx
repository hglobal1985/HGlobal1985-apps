/** AI助理(LINE)：和官方 LINE 的往來裡存好的網址。只能看，要說話到 LINE。 */
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, LoginPrompt, Screen, Text, TopBarButton } from "@kit/ui";
import type { LineMine } from "@shared/line.ts";
import { OaBar } from "@/features/locker/oa-bar.tsx";
import { useAway } from "@/shell/again.ts";
import { HelperFrame, type Said } from "./helper-frame.tsx";
import { tellHelper } from "./home-store.ts";
import { openUrl } from "./open-url.ts";

type LineTalk = { bound: boolean; items: { id: number; text: string; at: string }[] };
export default function LinePage() {
  const { c } = useTheme();
  const { state, viewAs } = useSession();
  useAway("chat", true);
  const on = !viewAs && state !== "guest" && state !== "unknown";
  const { data, fail, reload } = useApi<LineTalk>(on ? "/chat/line" : null, { fresh: 5, poll: 60 });
  const { data: line } = useApi<LineMine>(data?.bound ? "/line/mine" : null, { fresh: 300 });
  // 打開＝全部看過了。
  useEffect(() => {
    if (data) tellHelper("line");
  }, [data]);
  const rows = useMemo<Said[] | null>(
    () =>
      data
        ? data.items.map((m) => ({
            key: String(m.id),
            at: m.at,
            label: m.text,
            node: m.text.split("\n").map((u) => (
              <Text key={u} role="link" onPress={() => openUrl(u)} style={{ fontSize: 17, lineHeight: 24, color: c.accentText, textDecorationLine: "underline" }}>
                {u}
              </Text>
            )),
          }))
        : null,
    [data, c],
  );
  if (state === "guest" || viewAs)
    return (
      <Screen title="AI助理(LINE)" up="/chat">
        {viewAs ? <EmptyState icon="lock-closed-outline" title="這裡只有本人看得到" /> : <LoginPrompt />}
      </Screen>
    );
  if (data && !data.bound)
    return (
      <Screen title="AI助理(LINE)" up="/chat">
        <EmptyState icon="link-outline" title="還沒綁定官方 LINE" body="綁定以後，把照片、影片、檔案、連結傳給官方 LINE，就會存進你的雲端檔案。" action={<Button label="去綁定" href="/me/space" />} />
      </Screen>
    );
  return <HelperFrame kind="line" top={line ? <View style={{ padding: 10 }}><OaBar line={line} /></View> : null} rows={rows} fail={fail} onRetry={() => void reload()} empty="把照片、影片、檔案、連結傳給官方 LINE，存好的網址會出現在這裡。" note="這裡只顯示存好的網址；要傳東西請到官方 LINE" right={<TopBarButton icon="cloud-outline" label="我的雲端檔案" tone="text" href="/me/space" />} />;
}
