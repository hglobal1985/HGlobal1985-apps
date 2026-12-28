/** 展示：填資料的元件、上拉面板。 */
import { useState } from "react";
import { BottomSheet, Button, Check, Chips, DateSelect, Dropdown, EditSheet, Field, flashText, FormBlock, pickFiles, pickImages, SegmentTabs, Select, SheetRow, Slider, Stepper, SwitchRow, Text, today } from "@kit/ui";

const CITIES = ["台北", "新北", "桃園", "台中", "台南", "高雄"].map((label) => ({ key: label, label }));
const MANY = Array.from({ length: 30 }, (_, i) => ({ key: `c${i}`, label: `${i + 1} 號中心`, sub: i % 3 ? undefined : "這個中心有說明" }));

export default function Forms() {
  const [text, setText] = useState("");
  const [long, setLong] = useState("第一行\n第二行");
  const [q, setQ] = useState("");
  const [on, setOn] = useState(true);
  const [city, setCity] = useState<string | null>("台中");
  const [center, setCenter] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>(["台北"]);
  const [tab, setTab] = useState("a");
  const [n, setN] = useState(3);
  const [v, setV] = useState(0.4);
  const [day, setDay] = useState<string | null>(today());
  const [open, setOpen] = useState<null | "list" | "edit" | "long">(null);
  return (
    <>
      <FormBlock title="打字">
        <Field label="名字" value={text} onChange={setText} placeholder="怎麼稱呼你" hint="會顯示在留言旁邊" max={20} />
        <Field label="手機" value="0912" onChange={() => undefined} kind="tel" error="手機要 10 個數字" />
        <Field label="介紹" value={long} onChange={setLong} multiline rows={3} />
        <Field value={q} onChange={setQ} kind="search" placeholder="找課程、老師、中心…" />
        <Field label="不能改的" value="由會員中心帶入" onChange={() => undefined} disabled />
      </FormBlock>
      <FormBlock title="選">
        <SegmentTabs options={[{ key: "a", label: "列表", icon: "list" }, { key: "b", label: "縮圖", icon: "grid" }, { key: "c", label: "附件", count: 3 }]} value={tab} onChange={setTab} />
        <SegmentTabs options={["今天", "這週", "這個月", "全部"].map((label) => ({ key: label, label }))} value="今天" onChange={() => undefined} />
        <Dropdown label="城市（原地展開）" value={city} options={CITIES} onChange={setCity} />
        <Select label="中心（選項很多，有搜尋）" value={center} options={MANY} onChange={setCenter} onClear={() => setCenter(null)} />
        <Chips options={CITIES} many={tags} onMany={setTags} />
        <DateSelect label="上課日期" value={day} onChange={setDay} clearable />
      </FormBlock>
      <FormBlock title="開關、數字">
        <SwitchRow icon="notifications-outline" label="有新課程通知我" sub="按了馬上生效" value={on} onChange={setOn} />
        <SwitchRow icon="phone-portrait-outline" label="震動" value={false} onChange={() => undefined} why="這台裝置的瀏覽器不能震動" />
        <Check label="我看過了" value={on} onChange={setOn} />
        <Check label="不能勾的" value onChange={() => undefined} why="費用已經繳清" />
        <Stepper label="幾堂" value={n} onChange={setN} unit=" 堂" min={0} max={10} />
        <Slider label="音量" value={v} onChange={setV} onDrag={setV} valueText={`${Math.round(v * 100)}%`} />
      </FormBlock>
      <FormBlock title="選檔案">
        <Button variant="secondary" icon="image" label="選照片" onPress={() => void pickImages({ many: true }).then((x) => flashText(`選了 ${x.length} 張`, "plain"))} />
        <Button variant="secondary" icon="document" label="選檔案" onPress={() => void pickFiles({ many: true }).then((x) => flashText(`選了 ${x.length} 個`, "plain"))} />
      </FormBlock>
      <FormBlock title="上拉面板">
        <Button variant="secondary" label="選單面板" onPress={() => setOpen("list")} />
        <Button variant="secondary" label="很長的面板" onPress={() => setOpen("long")} />
        <Button variant="secondary" label="編輯面板（沒存會問）" onPress={() => setOpen("edit")} />
      </FormBlock>
      {open === "list" ? (
        <BottomSheet title="加到哪個清單" subtitle="可以選很多個" onClose={() => setOpen(null)}>
          <SheetRow title="我的收藏" subtitle="12 支" icon="ph-bookmark-simple-bold" selected onPress={() => undefined} />
          <SheetRow title="上台練習" icon="mic" count={5} onPress={() => undefined} />
          <SheetRow title="別人的清單" icon="lock-closed" why="只有主人可以加" onPress={() => undefined} />
          <SheetRow title="刪除清單" icon="trash" danger onPress={() => undefined} />
        </BottomSheet>
      ) : null}
      {open === "long" ? (
        <BottomSheet title="很長的清單" onClose={() => setOpen(null)} tall footer={<Button fullWidth label="好了" onPress={() => setOpen(null)} />}>
          {MANY.map((m) => (
            <SheetRow key={m.key} title={m.label} onPress={() => undefined} />
          ))}
        </BottomSheet>
      ) : null}
      {open === "edit" ? (
        <EditSheet title="編輯介紹" onClose={() => setOpen(null)} dirty={!!text} onSave={async () => void flashText("已儲存")}>
          <Field label="名字" value={text} onChange={setText} />
          <Text variant="callout" tone="muted">
            打了字再按取消、按返回、往下拉，都會先問要不要存。
          </Text>
        </EditSheet>
      ) : null}
    </>
  );
}
