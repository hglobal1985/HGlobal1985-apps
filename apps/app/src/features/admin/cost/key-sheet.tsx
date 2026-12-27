/** 換用量金鑰：一步一步說怎麼拿，貼上以後先試查一次，能用才存。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, flashText, Text } from "@kit/ui";
import type { CostPage } from "@shared/cost.ts";
import { COST } from "./part.ts";

export default function KeySheet({ p, onClose }: { p: CostPage; onClose: () => void }) {
  const { c, sz, sp } = useTheme();
  const [key, setKey] = useState("");
  const [mail, setMail] = useState("");
  const steps = [
    `按下面的「打開 Cloudflare 金鑰頁」。問要用哪一個帳號時，選寰宇的${p.account ? `（${p.account}）` : ""}。`,
    "按「Create token」，名稱填「用量保全」，選「Start from scratch」，範圍選「Entire Account」。",
    "權限找到「Account Analytics」，只勾「Read」，其他都不要勾。",
    "期限選「No expiration」（不過期）。",
    "按「Review token」再按「Create token」，複製那一串文字（只會出現一次）。",
    "回到這裡貼上，按「試查並儲存」。",
  ];
  const save = async () => {
    await api("PUT", `${COST}/key`, { key: key.trim(), mail });
    await refresh(COST, "/admin/health");
    flashText("可以用，已經存好");
  };
  return (
    <EditSheet title="用量金鑰" subtitle="只能讀用量，不能改任何東西" tall dirty={!!key.trim()} saveLabel="試查並儲存" onSave={save} onClose={onClose}>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: "row", gap: sp(10) }}>
          <View style={{ width: sz(26), height: sz(26), borderRadius: 999, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Text variant="caption" bold tone="accent">
              {i + 1}
            </Text>
          </View>
          <Text variant="callout" style={{ flex: 1 }}>
            {s}
          </Text>
        </View>
      ))}
      <Button fullWidth variant="secondary" icon="open-outline" label="打開 Cloudflare 金鑰頁" onPress={() => openOutside("https://dash.cloudflare.com/?to=/:account/settings/api-tokens")} />
      <Field label="金鑰" kind="password" paste value={key} onChange={setKey} placeholder="貼上那一串文字" hint="存好之後誰都看不到原本的內容。" />
      {p.mail ? null : <Field label="用量異常時寄信到" kind="email" value={mail} onChange={setMail} placeholder="信箱" />}
    </EditSheet>
  );
}
