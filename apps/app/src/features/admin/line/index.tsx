/** 後台「溝通 › 官方 LINE」：設定好了沒、下方選單、可以收回幾天；自動回覆的文字；誰綁了。按了就生效，五秒內可以復原。 */
import { useState } from "react";
import { api, errorText, put, refresh, useApi } from "@kit/data";
import { ErrorView, flashText, IconButton, lazyPart, SegmentTabs, SkeletonRows, undoBar, type UndoInfo } from "@kit/ui";
import type { LineAdmin } from "@shared/line.ts";
import { AdminScreen } from "../screen.tsx";
import { State } from "./state.tsx";

const Replies = lazyPart(() => import("./replies"));
const Binds = lazyPart(() => import("./binds"));
const LogSheet = lazyPart(() => import("../setting/log-sheet"));
const AT = "/admin/line";
const TABS = [
  { key: "state", label: "現在的狀況" },
  { key: "replies", label: "自動回覆" },
  { key: "binds", label: "誰綁了" },
] as const;

export default function LineAdminPage() {
  const { data, fail, loading, reload } = useApi<LineAdmin>(AT, { fresh: 0 });
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("state");
  const [log, setLog] = useState(false);
  /** 存好馬上換上新的；失敗回 false（面板留著讓他再按一次）。 */
  const save = async (x: Partial<Pick<LineAdmin, "replies" | "undoDays">>): Promise<boolean> => {
    try {
      const { undo, ...now } = await api<LineAdmin & { undo: UndoInfo }>("PUT", AT, x);
      put<LineAdmin>(AT, now);
      undoBar(undo, () => refresh(AT));
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <AdminScreen code="line" onRefresh={reload} right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => setLog(true)} />}>
      {data ? (
        <>
          <SegmentTabs options={TABS} value={tab} onChange={setTab} />
          {tab === "state" ? <State x={data} save={save} /> : tab === "replies" ? <Replies x={data} save={save} /> : <Binds total={data.bound} />}
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
      {log ? <LogSheet group="line" path={AT} onClose={() => setLog(false)} /> : null}
    </AdminScreen>
  );
}
