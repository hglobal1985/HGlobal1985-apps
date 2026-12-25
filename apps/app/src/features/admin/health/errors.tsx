/** 錯誤：同一種合成一列，處理過的收起來。 */
import { useState } from "react";
import { api, errorText, mutate } from "@kit/data";
import { Button, Card, flashText, Fold, lazyPart, ListRow, Pill, Section, Text } from "@kit/ui";
import type { HealthPage, SiteError } from "@shared/ops.ts";
import { agoText } from "@shared/time.ts";
import { HEALTH } from "./part.ts";

const ErrorSheet = lazyPart(() => import("./error-sheet"));
const SHOW = 6;
/** 標示處理過（或還沒）：畫面先換，伺服器說不行再換回來。 */
export async function mark(sig: string, done: boolean): Promise<void> {
  const same = (e: SiteError) => sig === "all" || e.sig === sig;
  await mutate<HealthPage>(HEALTH, (p) => ({ ...p, errors: p.errors.map((e) => (same(e) ? { ...e, done } : e)) }), () => api("POST", `${HEALTH}/errors/${sig}`, { done })).catch((e) => flashText(errorText(e), "bad"));
}
export function Errors({ list }: { list: SiteError[] }) {
  const [open, setOpen] = useState<SiteError | null>(null);
  const [all, setAll] = useState(false);
  const todo = list.filter((e) => !e.done);
  const done = list.filter((e) => e.done);
  const row = (e: SiteError, line: boolean) => (
    <ListRow key={e.sig} dense line={line} title={e.message} subtitle={`${e.src}${e.device ? `・${e.device}` : ""}`} note={`${agoText(e.lastAt)}・七天 ${e.n} 次`} onPress={() => setOpen(e)} right={e.today ? <Pill label={`今天 ${e.today}`} tone={e.today > 20 ? "danger" : "warning"} /> : undefined} />
  );
  return (
    <Section title="錯誤" look="plain" count={todo.length || null} right={todo.length > 1 ? <Button size="small" variant="ghost" label="全部處理過了" onPress={() => void mark("all", true)} /> : undefined}>
      <Card gap={0}>
        {todo.length ? null : (
          <Text variant="callout" tone="muted">
            這七天沒有還沒處理的錯誤。會員的畫面出錯時，會自己悄悄回報到這裡。
          </Text>
        )}
        {(all ? todo : todo.slice(0, SHOW)).map((e, i, a) => row(e, i < a.length - 1))}
        {!all && todo.length > SHOW ? <Button variant="ghost" fullWidth label={`看全部 ${todo.length} 種`} onPress={() => setAll(true)} /> : null}
      </Card>
      {done.length ? (
        <Fold title="處理過的" count={done.length} sub="同一種又發生時，會自己回到上面">
          {done.map((e, i) => row(e, i < done.length - 1))}
        </Fold>
      ) : null}
      {open ? <ErrorSheet e={open} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}
