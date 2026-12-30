/** 發布以前先看清楚：每一種身分會多看得到哪幾堂、會看不到哪幾堂。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Img, ListRow, Pill, Section } from "@kit/ui";
import type { AudienceBook, Impact } from "@shared/audience.ts";
import { WATCH_KINDS, WATCH_LABEL } from "@shared/member.ts";

export default function ImpactSheet({ book, impact, onClose }: { book: AudienceBook; impact: Impact; onClose: () => void }) {
  const { sp, sz } = useTheme();
  return (
    <BottomSheet title="發布以後會變怎樣" tall onClose={onClose}>
      <View style={{ gap: sp(20) }}>
        {WATCH_KINDS.filter((k) => impact[k].more.length || impact[k].less.length).map((k) => (
          <Section key={k} look="plain" title={WATCH_LABEL[k]} count={`多 ${impact[k].more.length}、少 ${impact[k].less.length}`} gap={0}>
            {[...impact[k].more.map((i) => ({ i, on: true })), ...impact[k].less.map((i) => ({ i, on: false }))].map(({ i, on }) => (
              <ListRow key={i} dense title={book.courses[i]!.title} leading={<Img src={book.courses[i]!.pic?.src} w={96} ratio={16 / 9} radius={8} style={{ width: sz(72) }} />} right={<Pill tone={on ? "success" : "danger"} label={on ? "會看得到" : "會看不到"} />} />
            ))}
          </Section>
        ))}
      </View>
    </BottomSheet>
  );
}
