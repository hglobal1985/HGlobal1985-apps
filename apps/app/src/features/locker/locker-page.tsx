/** 某某的雲端檔案（/TW1234567/LINE…）：整櫃、資料夾、單一檔案、還在存的那一則，都從這裡分出去。 */
import { useCallback, useState } from "react";
import { useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { EmptyState, ErrorView, lazyPart, Loading, LoginPrompt, Screen, shareIcon, SkeletonRows, TopBarButton } from "@kit/ui";
import type { LockerView } from "@shared/locker.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { ShareSheet } from "../share/share-button.tsx";
import { ofPath } from "./acts.ts";
import { LockerBoard } from "./board.tsx";
import { lockerPath, wayTo } from "./core.ts";
import { OwnerCard } from "./owner-card.tsx";

const FileView = lazyPart<{ id: string }>(() => import("./file-page.tsx").then((m) => ({ default: m.FileView })), <Loading />);
const WaitView = lazyPart<{ id: string }>(() => import("./wait-page.tsx"), <Loading />);

export default function LockerPage({ id, rest = "" }: ShortProps) {
  const [what, at = ""] = rest.split("/");
  if (what === "f" && at) return <FileView id={at} />;
  if (what === "w" && at) return <WaitView id={at} />;
  return <Whole id={id} folder={what === "d" ? at : ""} />;
}
function Whole({ id, folder }: { id: string; folder: string }) {
  const viewer = useViewer();
  const { data: view, fail, reload } = useApi<LockerView>(ofPath(id), { fresh: 30 });
  // 會員中心剛才沒回答，可能少列了幾個：過一會自己再問一次。
  useApi<LockerView>(view?.unsure ? ofPath(id) : null, { poll: 15 });
  const [share, setShare] = useState(false);
  const again = useCallback(() => reload(), [reload]);
  if (!view)
    return (
      <Screen title="雲端檔案" width="wide">
        {fail ? <ErrorView fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={8} picture />}
      </Screen>
    );
  const { who, mine } = view.locker;
  const dir = view.folders.find((d) => d.id === folder);
  if (folder && !dir)
    return (
      <Screen title={`${who.name}的頻道`} up={lockerPath(who)}>
        <EmptyState icon="lock-closed-outline" title="打不開這個資料夾" body="可能已經拿掉，或是主人只開放給特定的人。" />
        {viewer ? null : <LoginPrompt />}
      </Screen>
    );
  const up = dir ? lockerPath(who, view.folders, wayTo(view.folders, dir.parent).at(-1)?.id ?? "") : (who.code ? `/${who.code}` : "/home");
  return (
    <>
      <LockerBoard
        view={view}
        folder={folder}
        title={dir?.name ?? `${who.name}的頻道`}
        up={up}
        reload={again}
        right={<TopBarButton icon={shareIcon()} label="分享" onPress={() => setShare(true)} />}
        top={mine ? undefined : <OwnerCard who={who} />}
        foot={viewer ? undefined : <LoginPrompt compact title="登入後可以看到更多" body="有些檔案主人只開放給會員、團隊或中心的夥伴。" />}
      />
      {share ? <ShareSheet title={dir ? `${dir.name}（寰宇行動大學）` : `${who.name}的頻道`} url={lockerPath(who, view.folders, folder)} onClose={() => setShare(false)} /> : null}
    </>
  );
}
