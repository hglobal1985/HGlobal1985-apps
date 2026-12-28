/** 名稱下面那一排「收藏、分享、編輯」：系列、品牌、中心這些沒有讚和留言的頁共用這一份。 */
import { ActKey, ActRow } from "@kit/content";
import type { TileRef } from "@shared/walk/tile.ts";
import { AddKey } from "../lists/add.tsx";
import { ShareButton } from "./share-button.tsx";

export function HeadActs({ what, title, path, edit }: { what: TileRef; title: string; path: string; /** 可以改的人才給：去哪裡改。 */ edit?: string | null }) {
  return (
    <ActRow>
      <AddKey what={what} title={title} />
      <ShareButton inRow title={title} url={path} />
      {edit ? <ActKey icon="create-outline" label="編輯" href={edit} /> : null}
    </ActRow>
  );
}
