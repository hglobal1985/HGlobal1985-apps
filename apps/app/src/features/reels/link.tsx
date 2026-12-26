/** 在 App 裡點到短影音的分享連結（聊天、通知、留言裡的 /reel/…）：回短影音分頁，第一支放那一段。 */
import { useGlobalSearchParams, usePathname } from "expo-router";
import { useEffect } from "react";
import { go } from "@kit/layers";
import { Loading } from "@kit/ui";
import { openReel } from "./open-reel";

export default function ReelLink() {
  const path = usePathname();
  const { path: _path, ...q } = useGlobalSearchParams<Record<string, string>>();
  const search = Object.entries(q).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  useEffect(() => {
    openReel(search ? `${path}?${search}` : path);
    go("/", "back");
  }, [path, search]);
  return <Loading />;
}
