/** 從 LINE 傳來、還在存的那一則（LINE 回覆裡的連結）：每 15 秒看一次，存好了自己換成檔案頁，不另外通知。 */
import { useApi } from "@kit/data";
import { Button, EmptyState, ErrorView, Loading, Screen, Text } from "@kit/ui";
import type { LockerWait } from "@shared/locker.ts";
import { FileView } from "./file-page.tsx";

const SPACE = { label: "打開我的雲端檔案", href: "/me/space" };
export default function WaitView({ id }: { id: string }) {
  const path = `/locker/wait/${encodeURIComponent(id)}`;
  const { data, fail, reload } = useApi<LockerWait>(path, { fresh: 5 });
  useApi<LockerWait>(data?.state === "saving" ? path : null, { poll: 15 });
  if (data?.file && (data.state === "done" || data.state === "same")) return <FileView id={data.file} note={data.state === "same" ? "這個檔案以前就存過了，沒有重複存。" : undefined} />;
  return (
    <Screen title="雲端檔案">
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={() => void reload()} /> : <Loading />
      ) : data.state === "saving" ? (
        <>
          <Loading />
          <Text center variant="headline" bold>
            正在存進你的雲端檔案
          </Text>
          <Text center tone="muted">
            大的影片要幾分鐘。存好以後，這一頁會自己換成檔案；也可以先去看別的。
          </Text>
          <Button {...SPACE} variant="secondary" />
        </>
      ) : (
        <EmptyState icon="alert-circle-outline" title={data.state === "missing" ? "找不到這個檔案" : "這一個沒有存成功"} body={data.note || (data.state === "missing" ? "可能已經刪除了。" : "請再從 LINE 傳一次。")} action={<Button {...SPACE} />} />
      )}
    </Screen>
  );
}
