/** 夫妻：獎銜一起用還是各自維持、誰寫在前面、寫在一起怎麼稱呼、解除。改了馬上生效，不用對方同意。 */
import { useState } from "react";
import { View } from "react-native";
import { errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Chips, EditSheet, Field, flashText, ListRow, Avatar, personHref, Text, useSheetDismiss } from "@kit/ui";
import type { ProfileView } from "@shared/id-api.ts";
import { saveMine } from "../data.ts";

/** 換過 -1、-2 以後要知道的事（後台那一張也用）。 */
export const ONE_NOTE = "換了以後，以前印出來、存成圖片的條碼和個人頁網址會變成打開另一位，請重新存一次。分享過的清單和檔案不受影響。";

type Props = { profile: ProfileView; onClose: () => void; /** 去填會員編號。 */ onNumbers: () => void };
export function CoupleSheet({ profile, onClose, onNumbers }: Props) {
  // 解除以後畫面馬上變成沒有配偶：開著的這一張面板要留著原本的樣子滑下去
  const [mate] = useState(profile.couple);
  return mate ? <Mine profile={profile} mate={mate} onClose={onClose} /> : <None onClose={onClose} onNumbers={onNumbers} />;
}
function None({ onClose, onNumbers }: Omit<Props, "profile">) {
  return (
    <BottomSheet title="夫妻綁定" onClose={onClose}>
      <Text>夫妻共用同一個會員編號：把編號填成和另一半一樣，系統會問「你們是夫妻嗎」，按「是」就綁在一起了。</Text>
      <Text tone="muted">綁定以後，獎銜一起用比較高的那一個，名單上會寫成「甲&乙」。隨時可以解除。</Text>
      <Go onNumbers={onNumbers} />
    </BottomSheet>
  );
}
function Go({ onNumbers }: { onNumbers: () => void }) {
  const close = useSheetDismiss();
  return <Button fullWidth icon="create-outline" label="填會員編號" onPress={() => close(onNumbers)} />;
}

const nameOf = (short: string, name: string): string => short.trim() || name;
function Mine({ profile, mate, onClose }: { profile: ProfileView; mate: NonNullable<ProfileView["couple"]>; onClose: () => void }) {
  const { sp } = useTheme();
  const codes = mate.codes;
  const low = codes && [codes.me, codes.mate].sort()[0]!;
  const high = codes && [codes.me, codes.mate].sort()[1]!;
  const [was] = useState({ one: codes && codes.mate === low ? mate.id : profile.id, mode: mate.mode, first: mate.first === mate.id ? mate.id : profile.id, label: mate.label ?? "", short: mate.short ?? "" });
  const [v, setV] = useState(was);
  const put = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const pair = [nameOf(v.short, profile.name), mate.name];
  const together = v.label.trim() || (v.first === mate.id ? pair.reverse() : pair).join("&");
  const save = async () => {
    const couple = { ...(v.mode !== was.mode ? { mode: v.mode } : {}), ...(v.first !== was.first ? { first: v.first } : {}), ...(v.one !== was.one ? { one: v.one } : {}), ...(v.label !== was.label ? { label: v.label } : {}) };
    if (Object.keys(couple).length) await saveMine("me/couple", couple);
    if (v.short !== was.short) await saveMine("me/save", { short: v.short });
  };
  return (
    <EditSheet title="夫妻綁定" subtitle={mate.since ? `${mate.since.slice(0, 10).replaceAll("-", "/")} 開始` : undefined} dirty={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} onClose={onClose}>
      <ListRow title={mate.name} subtitle={mate.registered ? "看他的個人頁" : "還沒有註冊"} leading={<Avatar name={mate.name} src={mate.avatar} size={48} />} href={mate.registered ? personHref({ id: mate.id, name: mate.name }) : undefined} />
      <Chips
        label="獎銜"
        value={v.mode}
        options={[
          { key: "shared", label: "一起用比較高的" },
          { key: "separate", label: "各自用自己的" },
        ]}
        onChange={(mode) => put({ mode: mode as typeof v.mode })}
      />
      {low && high ? (
        <View style={{ gap: sp(6) }}>
          <Chips label={`對外的會員編號，誰是 -${low.at(-1)}`} value={v.one} options={[{ key: profile.id, label: `我（${profile.name}）` }, { key: mate.id, label: mate.name }]} onChange={(one) => put({ one })} />
          <Text bold>{`我 ${v.one === profile.id ? low : high}\n${mate.name} ${v.one === profile.id ? high : low}`}</Text>
          <Text variant="callout" tone="muted">
            {v.one === was.one ? "你改了就生效，另一半會自動換成另一個，不用他同意。" : ONE_NOTE}
          </Text>
        </View>
      ) : codes === null ? (
        <Text tone="muted">對外的會員編號：兩個人都註冊、也填了會員編號以後，才會分成 -1 和 -2，那時就可以在這裡換。</Text>
      ) : null}
      <Chips label="誰寫在前面" value={v.first} options={[{ key: profile.id, label: `我（${profile.name}）` }, { key: mate.id, label: mate.name }]} onChange={(first) => put({ first })} />
      <Field label="我的短名（選填）" value={v.short} onChange={(short) => put({ short })} max={20} placeholder={profile.name} hint="寫在一起時用它代替全名" />
      <Field label="兩個人合起來的稱呼（選填）" value={v.label} onChange={(label) => put({ label })} max={30} placeholder="例如：示範夫婦" />
      <View style={{ gap: sp(4) }}>
        <Text variant="callout" tone="muted">
          名單上會寫成
        </Text>
        <Text variant="headline">{together}</Text>
      </View>
      <End />
    </EditSheet>
  );
}
function End() {
  const [busy, setBusy] = useState(false);
  const close = useSheetDismiss();
  const end = async () => {
    setBusy(true);
    try {
      await saveMine("me/couple", { end: true });
      close();
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return <Button variant="danger" icon="unlink-outline" label="解除夫妻綁定" sub="獎銜各自回到自己的" loading={busy} onPress={() => void end()} />;
}
