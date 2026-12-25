/** 編輯用的小播放器（手機 App 版：先看影片的封面，包 App 時再接上播放）。 */
import { useImperativeHandle, type Ref } from "react";
import { Img } from "@kit/ui";
import type { PeekHandle, PeekProps } from "./peek-types.ts";

export type { PeekHandle, PeekProps };
export function Peek({ media, ref }: PeekProps & { ref?: Ref<PeekHandle> }) {
  useImperativeHandle(ref, () => ({ seek: () => undefined, play: () => undefined, pause: () => undefined }));
  return <Img src={media.poster} w={390} ratio={16 / 9} radius={14} />;
}
