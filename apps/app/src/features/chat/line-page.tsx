/** AI助理(LINE)（/chat/line）：官方 LINE 存好的網址，和訂閱的雲端檔案有新內容的通知。只能看，要說話到 LINE。 */
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, Screen, Text, TopBarButton } from "@kit/ui";
import { HELPER_NAME } from "@shared/chat.ts";
import type { LineMine } from "@shared/line.ts";
import { OaBar } from "@/features/locker/oa-bar.tsx";
import { NoticeSettings, useNotices, useSealed } from "@/features/notices/said.tsx";
import { weave } from "@/features/notices/weave.ts";
import { useAway } from "@/shell/again.ts";
import { recount } from "./counts.ts";
import { HelperFrame, type Said } from "./helper-frame.tsx";
import { tellHelper } from "./home-store.ts";
import { openUrl } from "./open-url.ts";

type LineTalk = { bound: boolean; items: { id: number; text: string; at: string }[] };
export default function LinePage() {
  useAway("chat", true);
  return useSealed("line") ?? <Line />;
}
const HOW = "綁定以後，把照片、影片、檔案、連結傳給官方 LINE，就會存進你的雲端檔案。";
function Line() {
  const { c, sp } = useTheme();
  const known = useSession().state !== "unknown";
  const { data, fail, reload } = useApi<LineTalk>(known ? "/chat/line" : null, { fresh: 5, poll: 60 });
  const { data: line } = useApi<LineMine>(data?.bound ? "/line/mine" : null, { fresh: 300 });
  const news = useNotices("line");
  // 打開＝存好的網址全部看過了（伺服器在給清單的時候就記好了）。
  const got = !!data;
  useEffect(() => {
    if (!got) return;
    tellHelper("line");
    recount();
  }, [got]);
  const rows = useMemo<Said[] | null>(() => {
    // 通知一時讀不到，存好的網址照樣看得到。
    if (!data || !(news.first || news.fail)) return null;
    const links = data.items.map((m) => ({
      key: String(m.id),
      at: m.at,
      label: m.text,
      node: m.text.split("\n").map((u) => (
        <Text key={u} role="link" onPress={() => openUrl(u)} style={{ fontSize: 17, lineHeight: 24, color: c.accentText, textDecorationLine: "underline" }}>
          {u}
        </Text>
      )),
    }));
    return weave(news.rows, links, !!news.more);
  }, [data, news.rows, news.first, news.fail, news.more, c]);
  const bind = <Button label="去綁定" href="/me/space" />;
  if (data && !data.bound && rows && !rows.length)
    return (
      <Screen title={HELPER_NAME.line} up="/chat" right={<NoticeSettings />}>
        <EmptyState icon="link-outline" title="還沒綁定官方 LINE" body={HOW} action={bind} />
      </Screen>
    );
  const top =
    data && !data.bound ? (
      <View style={{ backgroundColor: c.surface, padding: sp(14), gap: sp(10) }}>
        <Text>還沒綁定官方 LINE。{HOW}</Text>
        {bind}
      </View>
    ) : line ? (
      <View style={{ padding: 10 }}>
        <OaBar line={line} />
      </View>
    ) : null;
  return (
    <HelperFrame
      kind="line"
      top={top}
      rows={rows}
      fail={fail}
      onRetry={() => void Promise.all([reload(), news.reload()])}
      onTop={news.more ?? undefined}
      empty="把照片、影片、檔案、連結傳給官方 LINE，存好的網址會出現在這裡；訂閱的頻道有新內容，也在這裡告訴你。"
      note="這裡不能回覆；要傳東西請到官方 LINE"
      right={
        <>
          <TopBarButton icon="cloud-outline" label="我的雲端檔案" tone="text" href="/me/space" />
          <NoticeSettings />
        </>
      }
    />
  );
}
