/** 找課在原地打開的一個檔案：上面直接看（播放、放大、打開文件），能下載的有下載。留言、逐字稿、資訊在它的整頁。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { BoxWidth, radius } from "@kit/theme";
import { EmptyState, ErrorView, flashText, SkeletonRows } from "@kit/ui";
import { type LockerFilePage, RESTING } from "@shared/locker.ts";
import { saveUrl } from "../files/save";
import { pagePath } from "./acts.ts";
import { lockerPath } from "./core.ts";
import { FileStage } from "./stage.tsx";
import { fileUrl, useFileOpen } from "./use-open.tsx";
import { maySave } from "../files/save-gate.tsx";

export default function FileLook({ id }: { id: string }) {
  const { data, fail, reload } = useApi<LockerFilePage>(pagePath(id), { fresh: 30 });
  if (data) return <Shown d={data} />;
  if (!fail) return <SkeletonRows count={2} picture />;
  return fail.code === "locked" ? <EmptyState icon="lock-closed-outline" title="看不到這個檔案" body={fail.message} /> : <ErrorView fail={fail} onRetry={reload} />;
}
function Shown({ d }: { d: LockerFilePage }) {
  const { main, embedded, open, big } = useFileOpen(d);
  const [w, setW] = useState(0);
  const save = d.save ? { why: d.save.title, onPress: () => void maySave(d.save, open) } : d.download ? { why: d.nas === "rest" ? RESTING : undefined, onPress: () => d.nas === "rest" ? flashText(RESTING, "plain") : void saveUrl(fileUrl(d, d.download!)).catch((e: Error) => flashText(e.message, "bad")) } : null;
  useEffect(() => void api("POST", "/view", { kind: "file", id: d.file.id }).catch(() => undefined), [d.file.id]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ borderRadius: radius.lg, overflow: "hidden" }}>
      {w ? (
        <BoxWidth.Provider value={w}>
          <FileStage within d={d} main={main} up={lockerPath(d.who)} embedded={embedded} onOpen={open} save={save} onLevel={open} />
        </BoxWidth.Provider>
      ) : null}
      {big}
    </View>
  );
}
