/** 在課程裡改了上台者的獎銜、傳統職業，要一起寫進他的會員資料：會員資料只有會員中心能改，這裡只是替目前登入的人送過去，誰可以改也由會員中心決定。 */
import { api, refresh } from "@kit/data";
import { flashFail } from "@kit/ui";
import type { StudioOptions } from "@shared/studio-api.ts";
import { useMay, whoseOf } from "../admin/members/person/data.ts";

/** 選單由低到高或由高到低都可以：看第一個和最後一個誰的高度比較高。 */
export const higher = (ranks: StudioOptions["ranks"], a: number, b: number): boolean => (ranks[a]?.level ?? 0) > (ranks[b]?.level ?? 0);
export function useMemberSync(id: string | null, name: string) {
  const { hq, can } = useMay();
  const may = !!id && can(["rank", "job_title"]);
  return {
    can: may,
    /** 存好回 true；不行會跳出原因。 */
    save: async (fields: { rank?: string; job_title?: string[] }, say: string): Promise<boolean> => {
      if (!id || !may) return false;
      try {
        await whoseOf(id, name, hq).save({ fields }, say);
        void refresh("/studio/options");
        return true;
      } catch (e) {
        flashFail(e);
        return false;
      }
    },
  };
}
