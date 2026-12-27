/** AI助理(報名與審核)（/chat/task）：報名結果、開課提醒、訂閱、我的資料、繳作業系統的通知，和要處理的事。分不出是哪一位的通知都在這裡。 */
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { ErrorLine } from "@kit/ui";
import type { HomeworkNotices } from "@shared/talk.ts";
import { HelperFrame, type Said } from "@/features/chat/helper-frame.tsx";
import { useAway } from "@/shell/again.ts";
import { NoticeSettings, said, useNotices, useSealed } from "./said.tsx";
import { TodoCards, useTodos } from "./todos.tsx";
import { weave } from "./weave.ts";

export default function TaskPage() {
  useAway("chat", true);
  return useSealed("task") ?? <Task />;
}
function Task() {
  const { c, sp } = useTheme();
  const { rows, first, more, fail, reload } = useNotices("task");
  const todos = useTodos();
  // 繳作業系統的通知：即時去問那一邊，看過了也記在那一邊。讀不到時只說一句，不可以讓整頁失敗。
  const { data: hw } = useApi<HomeworkNotices>("/notices/homework", { fresh: 60 });
  useEffect(() => {
    if (hw?.items.some((x) => !x.read)) void api("POST", "/notices/homework/read").catch(() => undefined);
  }, [hw]);
  const all = useMemo<Said[] | null>(() => {
    if (!first) return null;
    const theirs = (hw?.items ?? []).map((x) => said({ key: `hw${x.id}`, at: x.at, title: x.title, body: x.body, read: x.read, from: "繳作業系統", onPress: () => openOutside(`${hw!.origin}${x.link}`) }));
    return weave(rows, theirs, !!more);
  }, [rows, first, hw, more]);
  return (
    <HelperFrame
      kind="task"
      rows={all}
      fail={fail}
      onRetry={() => void reload()}
      onTop={more ?? undefined}
      top={
        hw && !hw.ok ? (
          <View style={{ backgroundColor: c.surface, paddingHorizontal: sp(16), paddingVertical: sp(6) }}>
            <ErrorLine message="繳作業系統的通知現在讀不到，過一會兒會自己出現" />
          </View>
        ) : null
      }
      tail={todos?.n ? <TodoCards data={todos} /> : null}
      empty="目前沒有新的通知。有報名結果、開課提醒、要你處理的事，會在這裡告訴你。"
      note="這是系統通知，不能回覆"
      right={<NoticeSettings />}
    />
  );
}
