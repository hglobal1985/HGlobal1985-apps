/** 這種身分看得到、看不到哪幾堂；看不到的寫出原因，可以直接加進「額外可看」或「排除」。 */
import { useMemo, useState } from "react";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, Field, Img, List, ListRow, SegmentTabs } from "@kit/ui";
import { seenBy, whyHidden } from "@shared/audience.ts";
import { WATCH_LABEL } from "@shared/member.ts";
import { norm } from "@shared/text.ts";
import { editRule, type Part } from "./part.ts";

export default function CoursesSheet({ onClose, ...p }: Part & { onClose: () => void }) {
  const { sz } = useTheme();
  const [tab, setTab] = useState<"yes" | "no">("yes");
  const [q, setQ] = useState("");
  const seen = useMemo(() => seenBy(p.book, p.doc, p.kind), [p.book, p.doc, p.kind]);
  const all = p.book.courses.map((c, i) => ({ c, i }));
  const list = all.filter(({ c, i }) => seen.has(i) === (tab === "yes") && norm(c.title).includes(norm(q)));
  /** 看得到的改成看不到＝放進排除；看不到的改成看得到＝放進額外可看。 */
  const flip = (id: string, show: boolean) => {
    const key = `course:${id}`;
    const less = (l: string[]) => l.filter((k) => k !== key);
    editRule(p, (r) => (show ? { deny: less(r.deny), extra: [...less(r.extra), key] } : { extra: less(r.extra), deny: [...less(r.deny), key] }));
  };
  return (
    <BottomSheet title={WATCH_LABEL[p.kind]} subtitle="改了要按發布才會生效" tall onClose={onClose}>
      <SegmentTabs options={[{ key: "yes", label: "可以看", count: seen.size }, { key: "no", label: "還不能看", count: all.length - seen.size }]} value={tab} onChange={setTab} />
      <Field kind="search" value={q} onChange={setQ} placeholder="找課名" />
      <List
        items={list}
        keyOf={({ c }) => c.id}
        rowHeight={68}
        empty={<EmptyState compact icon="search" title={tab === "yes" ? "沒有可以看的課" : "全部都可以看"} />}
        render={({ c, i }) => (
          <ListRow
            title={c.title}
            subtitle={c.follows ? `${c.n} 筆教材・跟著系列的設定` : tab === "no" ? whyHidden(p.book, p.doc, p.kind, i) : `${c.n} 筆教材`}
            leading={<Img src={c.pic?.src} w={96} ratio={16 / 9} radius={8} style={{ width: sz(72) }} />}
            // 跟著系列的卡在系列設定一起改；這一堂自己設定只給夥伴看的，放進「額外可看」也沒有用。
            right={c.follows || (tab === "no" && p.kind !== "partner" && (c.scope === "hglobal" || c.scope === "center")) ? undefined : <Button size="small" variant="ghost" label={tab === "yes" ? "不要給他看" : "給他看"} onPress={() => flip(c.id, tab === "no")} />}
          />
        )}
      />
    </BottomSheet>
  );
}
