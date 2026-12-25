/** 放大看照片（全站共用）：左右換張、喜歡、存到手機、照片資訊。短片直接播。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, BottomSheet, flashText, IconButton, lazyPart, Lightbox, Menu, type MenuItem, saveImage } from "@kit/ui";
import type { ShotInfo } from "@shared/walk/album.ts";
import { did } from "../achieve/did.ts";

const Info = lazyPart(() => import("./info"));

export type ViewShot = { id: string; src: string; title: string; video?: string | null; /** 剛剛用多寬顯示它（先墊著，不會黑一下）。 */ w?: number };
export type PhotoViewerProps = {
  shots: readonly ViewShot[];
  start?: number;
  onClose: () => void;
  onIndex?: (i: number) => void;
  /** 有權限的人多出來的「⋯」（改日期、刪除）。 */
  more?: (shot: ViewShot) => (MenuItem | null | false)[];
};
export default function PhotoViewer({ shots, start, onClose, onIndex, more }: PhotoViewerProps) {
  return <Lightbox items={shots.map((s) => ({ url: s.src, caption: s.title, video: s.video, w: s.w }))} start={start} onClose={onClose} onIndex={onIndex} actions={(_, i) => (shots[i] ? <Tools key={shots[i].id} shot={shots[i]} more={more?.(shots[i]) ?? []} /> : null)} />;
}
function Tools({ shot, more }: { shot: ViewShot; more: (MenuItem | null | false)[] }) {
  const { c } = useTheme();
  const { viewer } = useSession();
  const url = `/photos/${shot.id}`;
  const { data } = useApi<ShotInfo>(url);
  const [info, setInfo] = useState(false);
  useEffect(() => void api("POST", "/view", { kind: "photo", id: shot.id }).catch(() => undefined), [shot.id]);
  const like = () => {
    if (!viewer) return void askLogin("登入後就能按喜歡");
    const on = !data?.liked;
    void mutate<ShotInfo, unknown>(url, (d) => ({ ...d, liked: on, likes: Math.max(0, d.likes + (on ? 1 : -1)) }), () => api("POST", "/like", { kind: "photo", id: shot.id, on })).catch((e) => flashText(errorText(e), "bad"));
  };
  return (
    <View style={{ flexDirection: "row" }}>
      <IconButton icon={data?.liked ? "heart" : "heart-outline"} label={data?.liked ? "取消喜歡" : "喜歡"} color={data?.liked ? c.danger : c.textOnAccent} onPress={like} />
      <IconButton
        icon="download-outline"
        label="存到手機"
        color={c.textOnAccent}
        onPress={() => {
          did("download_image");
          void saveImage(shot.video ?? shot.src, shot.title);
        }}
      />
      <IconButton icon="information-circle-outline" label="照片資訊" color={c.textOnAccent} onPress={() => setInfo(true)} />
      <Menu items={more} color={c.textOnAccent} />
      {info ? (
        <BottomSheet title="照片資訊" onClose={() => setInfo(false)}>
          <Info data={data} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
