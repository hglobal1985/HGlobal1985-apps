/** 展示：課程卡、清單、人、進度、各種狀態。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, CardGrid, CompactRow, CourseCard, EmptyState, ErrorLine, Fold, IconButton, Img, Lightbox, List, ListRow, FaceRing, FoldCard, LoadingRow, LoginPrompt, MaterialRow, PersonName, PersonRow, ProgressBar, ProgressRing, QrCode, Section, SkeletonRows, Text, UpgradingView } from "@kit/ui";
import { COVER, PEOPLE, TALL } from "./demo.ts";
import { fileIcon } from "@shared/file-icon.ts";
import { fileKind } from "@shared/links.ts";
import { SITES } from "@shared/sites.ts";

const FACES = PEOPLE.slice(0, 2).map((p) => ({ name: p.name, src: COVER }));
const FILES = ["ppt", "pdf"].map((t) => ({ icon: fileIcon(t), label: fileKind(t).label }));
const ROWS = Array.from({ length: 300 }, (_, i) => ({ id: i, title: `第 ${i + 1} 筆` }));

export default function Cards() {
  const { c, sp } = useTheme();
  const [big, setBig] = useState<number | null>(null);
  const row = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(12) } as const;
  const more = <IconButton icon="ellipsis-vertical" label="更多" />;
  return (
    <>
      <Section title="寰宇課程" icon="school" count={12} href="/find">
        <CardGrid min={150}>
          <CourseCard title="創辦人的第一堂課" sub="林示範・紅寶石" meta="12/28（日）中正中心" cover={COVER} tag={{ label: "報名中", tone: "danger" }} time="42 分鐘" action={more} href="/013" />
          <CourseCard title="標題很長的時候會換到第二行，不會只剩三個字" sub="王範例" cover={null} progress={0.4} href="/013" />
          <CourseCard title="白金以上才能看" cover={COVER} locked="限白金以上" href="/013" />
          <CourseCard title="失聯的圖自動換成圖示" cover="/api/v2/media/pub/no-such-file" href="/013" />
        </CardGrid>
      </Section>
      <Section title="橫的一列" icon="list" tint="red">
        <Card gap={0}>
          <CompactRow title="創辦人的第一堂課" sub="林示範" meta="12 堂・3 小時" cover={COVER} progress={0.6} action={more} href="/013" />
          <CompactRow title="從通知點進來的那一筆會標亮" meta="昨天" cover={null} highlight href="/013" />
          <CompactRow title="鎖住的" cover={COVER} locked="報名後可看" href="/013" />
        </Card>
      </Section>
      <Section title="教材" icon="play-circle" tint="blue">
        <Card gap={0}>
          <MaterialRow no={1} title="開場：為什麼要學" sub="8:20" done href="/013/1" />
          <MaterialRow no={2} title="現在這一堂" sub="12:05・看到 4:10" progress={0.35} now href="/013/2" action={more} />
          <MaterialRow no={3} title="聲音檔" sub="32:00" kind="sound" href="/013/3" />
          <MaterialRow no={4} title="講義" sub="PDF 2.3 MB" kind="file" href="/013/4" />
          <MaterialRow title="兩位輪流，看完了" sub="看完了・12 分鐘" done faces={FACES} files={FILES} href="/013/5" action={more} />
          <MaterialRow no={5} title="還不能看" locked="看完上一堂就會打開" />
        </Card>
      </Section>
      <Section title="人" icon="people" tint="teal">
        <Card>
          {PEOPLE.map((p) => (
            <PersonRow key={p.id} person={p} sub={p.id === "p1" ? "上台 12 次" : undefined} />
          ))}
          <View style={row}>
            <FaceRing people={FACES} />
            <FaceRing people={FACES.slice(0, 1)} progress={0.6} />
            <FaceRing people={[{ name: "王範例", src: null }]} done />
            <FaceRing people={FACES} locked />
            <FaceRing icon="document-text-outline" size={44} />
          </View>
          <FoldCard title="收合卡片" icon="people-outline" count={2} sub="點一下展開" peek={<Avatar name="林示範" src={COVER} size={32} />}>
            <Text>展開以後看得到的東西</Text>
          </FoldCard>
          <View style={row}>
            <Avatar name="林示範" src={null} size={64} ring={c.gold} />
            <Avatar name="王" src={COVER} size={64} />
            <PersonName person={PEOPLE[0]!} stacked />
          </View>
        </Card>
      </Section>
      <Section title="圖、進度" icon="image" tint="orange">
        <Card>
          <View style={row}>
            {[COVER, TALL].map((u, i) => (
              <Button key={u} size="small" variant="secondary" label={`放大看第 ${i + 1} 張`} onPress={() => setBig(i)} />
            ))}
          </View>
          <View style={row}>
            <View style={{ width: 120 }}>
              <Img src={COVER} ratio={16 / 9} radius={12} w={120} />
            </View>
            <View style={{ width: 70 }}>
              <Img src={TALL} ratio={0.7} radius={12} w={70} />
            </View>
            <ProgressRing value={0.7} label="七成" />
            <ProgressRing value={1} size={64}>
              <Text variant="tiny">完成</Text>
            </ProgressRing>
            <QrCode text={SITES.learn} size={120} />
          </View>
          <ProgressBar value={0.62} label="今天看了 18 分鐘" />
          <ProgressBar value={0.2} color={c.gold} height={5} />
        </Card>
      </Section>
      <Section title="清單列、收合" icon="reorder-three" tint="purple">
        <Card gap={0}>
          <ListRow title="報名通過了" subtitle="12/28 創辦人的第一堂課，記得帶名牌" note="5 分鐘前" icon="checkmark-circle" unread line onPress={() => undefined} />
          <ListRow title="讀過的" subtitle="一般的一列" icon="calendar" line onPress={() => undefined} />
          <Fold title="可以收合的一段" sub="按了展開" icon="folder" count={3} nest>
            <ListRow title="裡面第一個" dense />
            <ListRow title="裡面第二個" dense />
          </Fold>
        </Card>
      </Section>
      <Section title="狀態" icon="cloud-offline" tint="gray">
        <Card>
          <LoadingRow />
          <SkeletonRows count={2} />
          <ErrorLine message="讀不到，請再試一次" onRetry={() => undefined} />
          <EmptyState compact title="還沒有清單" body="看到喜歡的課，按「收藏」就會放在這裡。" action={<Button size="small" label="去找課" href="/find" />} />
          <LoginPrompt compact body="登入後就能留言、按讚。" />
          <UpgradingView compact onRetry={() => undefined} />
        </Card>
      </Section>
      <Section title="三百筆，只畫看得到的" icon="speedometer" count={ROWS.length}>
        <Card gap={0}>
          <List items={ROWS} keyOf={(r) => r.id} rowHeight={64} render={(r) => <ListRow title={r.title} icon="document-outline" line />} />
        </Card>
      </Section>
      {big !== null ? <Lightbox items={[{ url: COVER, caption: "橫的圖" }, { url: TALL, caption: "直的海報" }]} start={big} onClose={() => setBig(null)} /> : null}
    </>
  );
}
