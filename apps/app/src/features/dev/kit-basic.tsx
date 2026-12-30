/** 展示：文字、按鈕、小標籤、提示。 */
import { View } from "react-native";
import { RequestError } from "@kit/data";
import { useTheme } from "@kit/theme";
import { AppMark, Button, Card, choiceSheet, confirmAsk, confirmDanger, CountPill, flashFail, flashText, IconButton, LoginMark, Menu, OutlinePill, PageHeader, Pill, PillRow, Section, showFlash, Text, TopBarButton, undoBar, type ButtonVariant, type PillTone, type TextProps } from "@kit/ui";

const VARIANTS: [ButtonVariant, string][] = [["primary", "主要"], ["secondary", "次要"], ["ghost", "只有字"], ["danger", "淡紅"], ["cancel", "取消"], ["dangerSolid", "刪除"], ["register", "報名"], ["alertOutline", "審核中"]];
const TEXTS: [NonNullable<TextProps["variant"]>, string][] = [["display", "大標題 28"], ["title", "標題 20"], ["headline", "小標題 17"], ["body", "內文 16，一般說明都用這個"], ["callout", "次要說明 14"], ["caption", "小字 13"], ["tiny", "標籤 12"]];
const TONES: PillTone[] = ["muted", "accent", "success", "warning", "danger", "solid"];

export default function Basic() {
  const { sp } = useTheme();
  const row = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(10) } as const;
  return (
    <>
      <Section title="文字" icon="text">
        <Card>
          {TEXTS.map(([v, t]) => (
            <Text key={v} variant={v}>
              {t}
            </Text>
          ))}
          <View style={row}>
            <Text tone="muted">灰</Text>
            <Text tone="accent">主色</Text>
            <Text tone="danger">紅</Text>
            <Text tone="warning">橘</Text>
            <Text tone="success">完成</Text>
          </View>
        </Card>
      </Section>
      <Section title="按鈕" icon="radio-button-on" tint="blue">
        <Card>
          <View style={row}>
            {VARIANTS.map(([v, label]) => (
              <Button key={v} variant={v} label={label} onPress={() => flashText(`按了「${label}」`)} />
            ))}
          </View>
          <Button fullWidth icon="checkmark" label="撐滿整列" onPress={() => flashText("已儲存")} />
          <Button fullWidth variant="register" label="我要報名" sub="費用 300 元・限白金以上" />
          <Button fullWidth loading label="正在送出" />
          <Button fullWidth variant="secondary" label="不能按的按鈕" why="報名已經截止" />
          <View style={row}>
            <Button size="small" label="小按鈕" />
            <Button size="small" variant="secondary" icon="share-outline" label="分享" />
            <IconButton icon="heart-outline" label="讚" />
            <IconButton icon="notifications-outline" label="通知" badge={12} />
            <IconButton icon="trash-outline" label="刪除" danger look="soft" />
            <TopBarButton icon="search" label="搜尋" />
            <TopBarButton label="編輯" />
            <Menu
              items={[
                { label: "分享", icon: "share-outline", onPress: () => flashText("分享") },
                { label: "不能用的", icon: "download-outline", why: "手機版才有" },
                { label: "刪除", icon: "trash-outline", danger: true, onPress: () => undoBar("已刪除", () => flashText("放回來了")) },
              ]}
            />
          </View>
        </Card>
      </Section>
      <Section title="小標籤、數量" icon="pricetag" tint="orange">
        <Card>
          <View style={row}>
            {TONES.map((t) => (
              <Pill key={t} tone={t} label={t} icon="leaf" />
            ))}
          </View>
          <View style={row}>
            <CountPill count={8} />
            <CountPill count={120} tone="danger" />
            <CountPill count={3} tone="accent" small />
          </View>
          <PillRow>
            <OutlinePill icon="people-outline" text="一個名字很長很長的教育中心" />
            <OutlinePill icon="mic-outline" text="3 位講師" keep />
          </PillRow>
        </Card>
      </Section>
      <Section title="提示、確認" icon="chatbubble-ellipses" tint="purple">
        <Card>
          <View style={row}>
            <Button size="small" variant="secondary" label="一句話" onPress={() => flashText("已複製")} />
            <Button size="small" variant="secondary" label="出錯了" onPress={() => flashText("沒有網路，請再試一次", "bad")} />
            <Button size="small" variant="secondary" label="做不到，教他怎麼解決" onPress={() => flashFail(new RequestError("請先填好基本資料", 403, "needs_setup"))} />
            <Button size="small" variant="secondary" label="兩行說明" onPress={() => showFlash({ title: "已經幫你訂閱", body: "有新課程會通知你", icon: "notifications" })} />
            <Button size="small" variant="secondary" label="可以復原" onPress={() => undoBar("已移出清單", () => flashText("放回來了"))} />
            <Button size="small" variant="secondary" label="選一個" onPress={() => void choiceSheet({ title: "要放哪裡？", options: [{ key: "a", label: "放最前面", icon: "arrow-up" }, { key: "b", label: "放最後面", icon: "arrow-down" }] }).then((x) => x && flashText(`選了 ${x}`))} />
            <Button size="small" variant="secondary" label="問一下" onPress={() => void confirmAsk("要換成別的中心嗎？", "換了要重新審核")} />
            <Button size="small" variant="danger" label="打 ok 才刪" onPress={() => void confirmDanger("永久刪除這個檔案？", "刪了就救不回來")} />
          </View>
        </Card>
      </Section>
      <Section title="標誌、大標題" icon="image" tint="teal">
        <Card>
          <View style={row}>
            <AppMark size={48} />
            <LoginMark via="line" size={36} />
            <LoginMark via="google" size={30} />
            <LoginMark via="apple" size={30} />
          </View>
          <PageHeader title="頁面大標題" subtitle="下面一行說明" right={<Button size="small" label="新增" icon="add" />} />
        </Card>
      </Section>
    </>
  );
}
