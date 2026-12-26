/** 一個檔案的紀錄：誰放的、哪裡在用、以前的版本（可以換回去）、改過什麼。 */
import { useApi } from "@kit/data";
import { BottomSheet, Button, ErrorView, ListRow, Section, SkeletonRows, Text } from "@kit/ui";
import type { DepotAbout, DepotFile } from "@shared/depot.ts";
import { bytesText } from "@shared/locker.ts";
import { dayText, whenText } from "@shared/time.ts";
import { act } from "./acts.ts";

export function AboutSheet({ file: f, onClose }: { file: DepotFile; onClose: () => void }) {
  const { data, fail, reload } = useApi<DepotAbout>(`/depot/files/${f.id}`, { fresh: 0 });
  return (
    <BottomSheet title="紀錄" subtitle={f.name} tall onClose={onClose}>
      {data ? <Inside d={data} /> : fail ? <ErrorView fail={fail} onRetry={reload} compact /> : <SkeletonRows />}
    </BottomSheet>
  );
}
function Inside({ d }: { d: DepotAbout }) {
  return (
    <>
      <Text tone="muted">{`${dayText(d.file.at)}${d.by ? ` ${d.by.name}` : ""}放進來的`}</Text>
      <Section title="哪裡在用" count={d.uses.length} look="plain">
        {d.uses.length ? d.uses.map((u, i) => <ListRow key={i} icon="school-outline" title={u.title} subtitle={`《${u.course}》`} href={u.path} />) : <Text tone="muted">沒有課程在用</Text>}
      </Section>
      {d.versions.length ? (
        <Section title="以前的版本" count={d.versions.length} look="plain">
          {d.versions.map((v) => (
            <ListRow key={v.v} icon="document-outline" title={v.name} subtitle={[dayText(v.at), v.by, v.size ? bytesText(v.size) : ""].filter(Boolean).join("・")} right={<Button size="small" variant="secondary" label="換回這一版" onPress={() => void act("POST", `/depot/files/${d.file.id}/versions/${v.v}`)} />} />
          ))}
        </Section>
      ) : null}
      <Section title="改過什麼" look="plain">
        {d.log.length ? d.log.map((x) => <ListRow key={x.id} title={x.say} subtitle={[x.detail, `${x.by}・${whenText(x.at)}`].filter(Boolean).join("\n")} />) : <Text tone="muted">還沒有紀錄</Text>}
      </Section>
    </>
  );
}
