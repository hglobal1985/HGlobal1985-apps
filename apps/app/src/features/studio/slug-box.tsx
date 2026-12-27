/** 網址第一段（系列、中心、分類）：打一個字就看得到完整的；不合格、有人用了當下就說。 */
import { useEffect, useState } from "react";
import { useApi, withQuery } from "@kit/data";
import { UrlBox } from "@kit/ui";
import { slugWhy } from "@shared/new-series.ts";
import type { SlugRow } from "@shared/studio-api.ts";

type Props = { kind: SlugRow["kind"]; /** 還沒建立的是空白。 */ id: string; slug: string; /** 現在存的那一個。 */ was: string; /** 沒有取名稱時的網址。 */ plain?: string; say?: string; when?: string };
/** 回：不能用的原因；空白＝可以用。 */
export function useSlugWhy({ kind, id, slug, was }: Pick<Props, "kind" | "id" | "slug" | "was">): string {
  const own = slug.trim();
  const local = own === was ? "" : slugWhy(own);
  const [ask, setAsk] = useState(own);
  useEffect(() => {
    const t = setTimeout(() => setAsk(own), 350);
    return () => clearTimeout(t);
  }, [own]);
  const { data } = useApi<{ why: string }>(ask && ask !== was && !slugWhy(ask) ? withQuery("/studio/slugs/why", { kind, id, slug: ask }) : null, { fresh: 30 });
  return local || (own && own !== was && ask === own ? (data?.why ?? "") : "");
}
export function SlugBox({ kind, id, slug, was, plain, say, when = "儲存" }: Props) {
  const why = useSlugWhy({ kind, id, slug, was });
  const own = slug.trim();
  return <UrlBox path={own ? `/${own}` : (plain ?? null)} live={own === was && (!!own || !!plain)} when={when} bad={why || undefined} say={own ? say : plain ? "還沒取英文名稱，先用這一個" : "打了英文名稱，這裡就會出現完整的網址"} />;
}
