/** 在課程裡改了上台者的獎銜、傳統職業，要一起寫進他的會員資料：會員資料只有會員中心能改，這裡只是替目前登入的人送過去，誰可以改也由會員中心決定。 */
import { api, refresh } from "@kit/data";
import { flashFail } from "@kit/ui";
import type { StudioOptions } from "@shared/studio-api.ts";
import { canPage } from "@shared/pages/index.ts";
import { useViewer } from "@kit/session";
import { useMay, whoseOf } from "../admin/members/person/data.ts";
import { send } from "../admin/speakers/act.ts";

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
/**
 * 這位上台者登記的傳統職業，全站共用的那一份：會員的在會員資料，還沒註冊的在後台「上台的人」。
 * why＝不能改全站那一份的原因；空白＝可以。
 */
export function useJobSync(who: { member: string | null; person: string; name: string }): { can: boolean; why: string; what: string; save: (jobs: string[], say: string) => Promise<boolean> } {
  const sync = useMemberSync(who.member, who.name);
  const boss = canPage(useViewer(), "speakers");
  if (who.member) return { can: sync.can, why: sync.can ? "" : "你不能改他的會員資料，要請總部或他的中心改", what: "會員資料", save: (jobs, say) => sync.save({ job_title: jobs }, say) };
  const can = !!who.person && boss;
  return {
    can, what: "上台者資料",
    why: can ? "" : who.person ? "只有超級管理員可以改全站的上台者資料" : "這位還沒發布過，全站還沒有他的資料",
    save: async (jobs) => {
      if (!can || !(await send("PUT", `/${who.person}`, { title: jobs.join("、") }))) return false;
      void refresh("/studio/options");
      return true;
    },
  };
}
