/** 教材列的上台者：一位一行往下列，夫妻合成一行（杜杜龍 2026-12-30）。一行有好幾個傳統職業時，每秒換一個。 */
import type { Who } from "@shared/content.ts";
import type { PagePerson } from "@shared/watch/course.ts";
import { hasTurns, speakerLines } from "@shared/watch/steps.ts";
import { ROW_NOTE, Text } from "@kit/ui";
import { useTurn } from "@kit/ui/turn.ts";

export function WhoLines({ list, names, locked }: { list: readonly Who[]; names: ReadonlyMap<string, PagePerson>; locked: boolean }) {
  return speakerLines(list, names, useTurn(hasTurns(list, names))).map((line, i) => (
    // 固定一行：換傳統職業的時候，下面的東西才不會跳。
    <Text key={i} variant="caption" style={ROW_NOTE} lines={1} tone={locked ? "muted" : "default"}>
      {line}
    </Text>
  ));
}
