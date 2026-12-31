/** 上台者的傳統職業：一個一個的膠囊標籤，長按可以拖著換順序（電腦按左右鍵也可以）。改了一起寫進全站的那一份（會員資料，或還沒註冊的「上台的人」）；拿掉他原本登記的一定先問，可以只拿掉這一場（杜杜龍 2026-12-31）。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { ChipSort, choiceSheet, Field, Press, Text } from "@kit/ui";
import { fitJobs, jobsAfter, titlesOf } from "@shared/rank-short.ts";
import type { PersonPick } from "@shared/studio-api.ts";
import { LIMITS, type PersonDoc } from "@shared/studio.ts";
import { useJobSync } from "./member-sync.ts";
import { Group, Hint } from "./parts.tsx";

export function Jobs({ p, known, why, onPut }: { p: PersonDoc; known: PersonPick | undefined; why?: string | undefined; onPut: (patch: Partial<PersonDoc>) => void }) {
  const { c, sz, sp } = useTheme();
  const [text, setText] = useState("");
  const list = titlesOf(p.title);
  const sync = useJobSync({ member: known?.who ?? p.member ?? null, person: p.id, name: p.name });
  const mine = known?.jobs ?? [];
  const rest = mine.filter((x) => !list.includes(x));
  const long = (l: string[]) => l.join("、").length > LIMITS.personTitle;
  /** 先存全站的那一份，成功了這一場才跟著改，兩邊不會不一樣。 */
  const put = async (next: string[], say: string) => {
    if (sync.can && !(await sync.save(jobsAfter(mine, list, next), say))) return;
    onPut({ title: fitJobs(next) });
  };
  const add = () => {
    const next = [...new Set([...list, ...titlesOf(text)])];
    if (next.length === list.length || long(next)) return;
    setText("");
    void put(next, `已加入${p.name}的${sync.what}`);
  };
  /**
   * 拿掉他原本登記的：一定先問，並且說清楚會動到哪裡（杜杜龍 2026-12-31）。不同時期的演講職業本來就會不一樣，所以可以只拿掉這一場的。
   * 只有這一場才寫的（沒有登記過），拿掉不影響別的地方，不用問。
   */
  const drop = async (x: string) => {
    const next = list.filter((y) => y !== x);
    const stranger = !p.id && !p.member;
    if (stranger || (known && !mine.includes(x))) return onPut({ title: fitJobs(next) });
    const pick = await choiceSheet({
      title: `要移除「${x}」嗎？`,
      message: `「${x}」是${p.name}原本登記的傳統職業。`,
      options: [
        { key: "here", label: "只移除這一場", sub: `${p.name}登記的資料不變，其他地方照舊`, icon: "ph-calendar-dots-fill", tone: "primary" },
        { key: "all", label: "全網站一起移除", sub: `會改掉${p.name}的${sync.what}：個人頁、找課、問 AI 的名單、以後上台自動帶的職業都會變。其他場已經寫好的不動`, icon: "ph-trash-bold", tone: "danger", ...(known ? (sync.why ? { why: sync.why } : {}) : { why: "還在讀他的資料，等一下再試" }) },
      ],
    });
    if (pick === "here") onPut({ title: fitJobs(next) });
    if (pick === "all") void put(next, `已從${p.name}的${sync.what}刪除「${x}」`);
  };
  const full = long([...list, ...titlesOf(text)]);
  return (
    <Group title="上台時的傳統職業">
      {list.length ? <ChipSort items={list} disabled={!!why} onDrop={(x) => void drop(x)} onChange={(next) => void put(next, `已更新${p.name}${sync.what}的順序`)} /> : null}
      {why ? null : (
        <Field
          value={text}
          onChange={setText}
          onEnter={add}
          placeholder={list.length ? "再加一個" : "例如：國小老師、護理師"}
          max={LIMITS.personTitle}
          error={full && text ? `全部加起來最多 ${LIMITS.personTitle} 個字` : undefined}
          right={
            text.trim() ? (
              <Press label="加入" onPress={add} style={{ minHeight: sz(40), justifyContent: "center", paddingHorizontal: sp(12), marginRight: -6, borderRadius: 12, backgroundColor: c.accent }}>
                <Text variant="callout" bold tone="onAccent">
                  加入
                </Text>
              </Press>
            ) : null
          }
        />
      )}
      {why || !rest.length ? null : <Hint>{`${sync.what}還有：${rest.join("、")}`}</Hint>}
      {why ? null : <Hint>{sync.can ? `長按標籤可以換順序。新增和換順序會一起寫進${p.name}的${sync.what}；移除的時候會問你是只改這一場、還是全網站。` : known?.who || p.member ? "長按標籤可以換順序。你不能改他的會員資料，這裡只改這一場。" : "長按標籤可以換順序。"}</Hint>}
    </Group>
  );
}
