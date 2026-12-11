import { useMemo, useState } from "react";
import { api } from "@/api/client";
import { isSuperAdmin } from "@/lib/roles";
import { useApi, useSession } from "@/state/session";
import { flashText } from "@/ui/flash-notice";
import type { BlockOrderApi } from "@/ui";

/**
 * 編輯面板區塊順序（杜杜龍 2026-12-11）：讀全站一份「區塊標題先後」，超級管理員按上移／下移就存回伺服器。
 * `EditSheet` 自動用它（所有編輯上拉面板一律可排序）；細節見 packages/ui 的 form-block.tsx 與 docs/rules/ui-modules.md。
 */
export function useBlockOrder(): BlockOrderApi {
  const { member } = useSession();
  const { data, reload } = useApi<{ order: string[] }>("/block-order");
  const [local, setLocal] = useState<string[] | null>(null);
  const canEdit = isSuperAdmin(member);
  const order = local ?? data?.order ?? [];
  return useMemo(
    () => ({
      order,
      canEdit,
      save: (next: string[]) => {
        setLocal(next);
        api("PUT", "/admin/block-order", { order: next })
          .then(() => reload())
          .catch((e: Error) => {
            setLocal(null);
            flashText(`區塊順序沒存成功：${e.message}`);
          });
      },
    }),
    [order, canEdit, reload],
  );
}
