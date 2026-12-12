import { lookupSharerRank, prefetchMemberFields, staffSearch } from "../central.ts";
import { type Ctx, fail, requireMember } from "../api-core.ts";
import { enrichPeople } from "./orders.ts";

type Handler = (ctx: Ctx, m: string[]) => Promise<unknown>;

/**
 * 檢視身份：挑會員用的名單（只有超級管理員；用本人 Token 向會員中心查，名單不保存、搜尋字不寫日誌）。
 * scope=roles（預設）＝有職務的人；scope=all＝全部會員（分頁）；q＝搜尋姓名。每位附上獎銜，畫面用它篩選。
 */
export const viewAsRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/view-as\/members$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (s.kind !== "central" || !s.roles.includes("super_admin")) return fail(403, "forbidden", "只有超級管理員可以使用「檢視身份」");
      const sp = ctx.url.searchParams;
      const q = (sp.get("q") ?? "").trim().slice(0, 30);
      const r = await staffSearch(s.token, q || undefined, { all: sp.get("scope") === "all", order: "newest", cursor: (sp.get("cursor") ?? "").slice(0, 300) || null, limit: 30 });
      if (!r.available) return fail(403, "forbidden", "會員中心不允許查詢會員名單");
      const secret = ctx.env.CENTRAL_SERVICE_SECRET;
      const ids = r.members.map((m) => m.memberId);
      await prefetchMemberFields(secret, ids.slice(0, 100), ["rank"]).catch(() => undefined);
      const [people, ranks] = await Promise.all([enrichPeople(ctx, r.members.map((m) => ({ ...m, avatarUrl: null as string | null }))), Promise.all(ids.map((id, i) => (i < 100 ? lookupSharerRank(secret, id).catch(() => null) : null)))]);
      return {
        roleOptions: r.assignable,
        next: r.next ?? null,
        members: people.map((m, i) => ({ memberId: m.memberId, name: m.legalName || m.name, center: m.center ?? "", avatarUrl: m.avatarUrl ?? null, roles: m.roles, rankCode: ranks[i]?.rankCode ?? "", rankLabel: ranks[i]?.rankLabel ?? "" })),
      };
    },
  ],
];
