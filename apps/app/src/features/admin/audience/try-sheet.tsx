/** 試滑看看：照現在草稿的比例抽 20 支，看看順序和感覺。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, Img, lazyPart, ListRow, Text } from "@kit/ui";
import { trySlide } from "@shared/audience.ts";
import { WATCH_LABEL } from "@shared/member.ts";
import { allTopics } from "@shared/topics.ts";
import type { Part } from "./part.ts";

const LessonSheet = lazyPart(() => import("../words/lesson-sheet"));

export default function TrySheet({ book, doc, kind, onClose }: Part & { onClose: () => void }) {
  const { sz } = useTheme();
  const [again, setAgain] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  // again 只是用來重抽一次。
  // eslint-disable-next-line hooks/exhaustive-deps
  const list = useMemo(() => trySlide(book, doc, kind, 20), [book, doc, kind, again]);
  const topics = allTopics(doc.topics);
  return (
    <BottomSheet title="試滑看看" subtitle={`「${WATCH_LABEL[kind]}」接下來可能滑到的 20 支；點一支看它的標籤`} tall onClose={onClose} right={<Button size="small" variant="secondary" icon="refresh" label="再抽一次" onPress={() => setAgain(again + 1)} />}>
      {list.length ? null : <EmptyState icon="videocam-off" title="沒有可以推的影片" body="他看得到的課裡面，現在沒有影片。" />}
      {list.map((x, n) => {
        const l = book.lessons[x.i]!;
        const course = book.courses[l.c]!;
        const t = topics.find((g) => g.id === x.topic)!;
        return (
          <ListRow
            key={`${again}-${l.id}`}
            dense
            title={l.title}
            onPress={() => setOpen(l.id)}
            subtitle={`${t.name}・${course.title}`}
            leading={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text variant="caption" tone="muted" style={{ width: sz(20), textAlign: "right" }}>
                  {n + 1}
                </Text>
                <Img src={course.pic?.src} w={96} ratio={16 / 9} radius={8} style={{ width: sz(72), borderLeftWidth: 5, borderLeftColor: t.color }} />
              </View>
            }
          />
        );
      })}
      {open ? <LessonSheet id={open} onClose={() => setOpen(null)} /> : null}
    </BottomSheet>
  );
}
