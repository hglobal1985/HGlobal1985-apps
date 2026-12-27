/** 會加進去的每一個：名稱照規則即時算好；不要的點一下取消。 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Chips, flashText, Icon, Press, Text } from "@kit/ui";
import { flipFile, isPicked } from "@shared/import-dirs.ts";
import { type FoundItem, type FoundList, isOnlineKind, pickTypes, SYNC_KINDS, syncNames, type SyncRule, typeAndSize, typesIn, typesOn, wanted } from "@shared/imports.ts";
import type { FileKind } from "@shared/links.ts";
import { blankLesson } from "@shared/studio.ts";
import { clock, dayText } from "@shared/time.ts";
import { Thumb } from "../thumb.tsx";
import { DirAgain, DirTree } from "./dir-tree.tsx";
import { type ListPlan, pickOf, withPick } from "./pour.ts";

const FIRST = 30;
type Plan = Pick<ListPlan, "found" | "rule" | "off">;
type Props = {
  plan: Plan;
  /** 這張卡已經有的（還沒發布的也算）；null＝照伺服器說的。 */
  here: ReadonlyMap<string, string> | null;
  /** 檔案類型、資料夾（存在規則裡，以後自動檢查也照它）和單獨不要的檔案，一起換。 */
  onPlan?: (next: Pick<ListPlan, "rule" | "off">) => void;
  /** 只能改規則，不能一個一個挑（已經設好的那一份）。 */
  ruleOnly?: boolean;
  /** 有資料夾讀不到時，再讀一次。 */
  onAgain?: () => void;
  busy?: boolean;
};
export function Preview({ plan, here, onPlan, ruleOnly, onAgain, busy }: Props) {
  const { sp } = useTheme();
  const [all, setAll] = useState(false);
  const { found, rule, off } = plan;
  const { unit } = SYNC_KINDS[found.kind];
  const { list, names, pick } = useMemo(() => {
    // 不要的資料夾裡的照樣列出來（變淡），才勾得回來。
    const items = wanted(found.items, { ...rule, skipDirs: undefined });
    const now = pickOf({ rule, off });
    const on = items.filter((x) => isPicked(x, now));
    const made = syncNames(rule, on);
    return { list: items, names: new Map(on.map((x, i) => [x.ref, made[i]!])), pick: now };
  }, [found, rule, off]);
  const had = useCallback((x: FoundItem) => (here ? here.has(x.ref) : x.have), [here]);
  const open = list.filter((x) => !had(x));
  const n = open.filter((x) => isPicked(x, pick)).length;
  const out = found.items.length - list.length;
  const each = onPlan && !ruleOnly ? onPlan : undefined;
  const put = onPlan && ((p: typeof pick) => onPlan(withPick({ rule, off }, p)));
  const row = (x: FoundItem) => <Row key={x.ref} x={x} name={names.get(x.ref) ?? x.title} on={isPicked(x, pick)} had={had(x)} onPress={each && put ? () => put(flipFile(found.items, found.dirs ?? [], pick, x)) : undefined} />;
  return (
    <View style={{ gap: sp(8) }}>
      {onPlan ? <TypePick found={found} rule={rule} onRule={(r) => onPlan({ rule: r, off })} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 44 }}>
        <Text bold style={{ flex: 1 }}>
          會加 {n} {unit}
          {list.length > open.length ? `，已經有 ${list.length - open.length} ${unit}` : ""}
        </Text>
        {each && open.length > 1 ? (
          <Press label={n ? "全部不要" : "全部都要"} onPress={() => put!({ skip: [], off: new Set(n ? open.map((x) => x.ref) : []) })} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: sp(8) }}>
            <Text tone="accent" bold>
              {n ? "全部不要" : "全部都要"}
            </Text>
          </Press>
        ) : null}
      </View>
      {out || found.note ? (
        <Text variant="caption" tone="muted">
          {[out ? `另外 ${out} ${unit}${[wanted(found.items, { types: rule.types, only: [] }).length < found.items.length ? "不是打勾的檔案類型" : "", rule.only.length ? "標題沒有那些字" : ""].filter(Boolean).join("，或")}，不會加` : "", found.note].filter(Boolean).join("。")}
        </Text>
      ) : null}
      {found.dirs && onAgain ? <DirAgain dirs={found.dirs} busy={busy} onAgain={onAgain} /> : null}
      {found.dirs ? <DirTree items={found.items} dirs={found.dirs} shown={list} pick={pick} had={had} onPick={put} file={row} /> : (all ? list : list.slice(0, FIRST)).map(row)}
      {!found.dirs && !all && list.length > FIRST ? <Button variant="secondary" fullWidth label={`看全部 ${list.length} ${unit}`} onPress={() => setAll(true)} /> : null}
    </View>
  );
}
/** 要加哪幾種檔案：有打勾的才會加，沒打勾的一定不加。只有一種就不用問。 */
export function TypePick({ found, rule, onRule }: { found: Pick<FoundList, "items">; rule: SyncRule; onRule: (rule: SyncRule) => void }) {
  const { sp } = useTheme();
  const kinds = useMemo(() => typesIn(found.items, rule.types), [found, rule.types]);
  if (kinds.length < 2 && !rule.types.length) return null;
  const all = kinds.map((k) => k.key);
  const on = typesOn(all, rule.types);
  const flip = (next: FileKind[]) => {
    const types = pickTypes(all, next);
    if (types) onRule({ ...rule, types });
    else flashText("至少要留一種", "bad");
  };
  const docs = kinds.filter((k) => isOnlineKind(k.key) && !on.includes(k.key)).reduce((n, k) => n + k.count, 0);
  return (
    <View style={{ gap: sp(6) }}>
      <Chips label="要加哪幾種檔案" options={kinds.map((k) => ({ ...k, icon: on.includes(k.key) ? ("ph-check-bold" as const) : ("ph-plus-bold" as const) }))} many={on} onMany={flip} />
      <Text variant="caption" tone="muted">
        {docs ? `有打勾的才會加。${docs} 個 Google 線上文件不是檔案，先不勾；以後自動檢查也不會加。` : "有打勾的才會加；以後自動檢查也照這樣。"}
      </Text>
    </View>
  );
}
function Row({ x, name, on, had, onPress }: { x: FoundItem; name: string; on: boolean; had: boolean; onPress?: () => void }) {
  const { c, sp } = useTheme();
  const facts = [x.what ? typeAndSize(x.what, x.file?.size ?? 0) : "", x.media?.seconds ? clock(x.media.seconds) : "", x.on ? dayText(x.on) : "", name === x.title ? "" : `原名：${x.title}`].filter(Boolean).join("・");
  const flag = had ? "這張卡已經有了" : x.gone ? "之前刪掉過" : x.media?.dead ? "不能在別的網站播，會存成連結" : x.same ? `《${x.same}》也有，照樣可以加` : "";
  return (
    <Press squeeze="row" role="checkbox" aria-checked={on && !had} disabled={had || !onPress} label={name} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 56, opacity: had || !on ? 0.5 : 1 }}>
      <Thumb lesson={blankLesson(x.ref, { media: x.media?.id ?? null, files: x.file ? [{ ...x.file, type: x.what ?? x.file.type }] : [] })} media={x.media ?? undefined} w={72} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={2} style={{ lineHeight: 20 }}>
          {name}
        </Text>
        {facts ? (
          <Text variant="caption" tone="muted" lines={2}>
            {facts}
          </Text>
        ) : null}
        {flag ? (
          <Text variant="caption" tone={had ? "muted" : "warning"} lines={1}>
            {flag}
          </Text>
        ) : null}
      </View>
      {had || !onPress ? null : <Icon name={on ? "ph-check-circle-fill" : "ph-circle"} size={26} color={on ? c.accent : c.textMuted} />}
    </Press>
  );
}
