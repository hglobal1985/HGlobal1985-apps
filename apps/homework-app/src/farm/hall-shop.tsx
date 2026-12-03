/** 交誼廳「商店」（從 ada-hall.tsx 拆出，杜杜龍 2026-12-03，內容不變）。 */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SHOP_CATS, type ShopCat, type ShopItem, type ShopView } from "@homework/contract";
import { api } from "@/api/client";
import type { ArtName } from "@/farm/art";
import { Sprite } from "@/farm/sprite";
import { celebrate } from "@/farm/fx";
import { Coin, FarmPanel, GameText, Mci } from "@/farm/ui";
import { useData } from "@/state/session";
import { GameDialog } from "@/lib/game-dialog";
import { Dropdown } from "@/ui/dropdown";
import { Btn, Chip, Empty, Field, flash, flashError, Loading, Note, Sheet, T } from "@/kit";


const SHOP_ART: Record<string, ArtName> = { pet_cat: "cat", pet_bunny: "bunny", pet_dog: "dog", deco_rainbow: "rainbow", deco_flowers: "flowers" };
/** 商店有素材畫的幾件（其餘用表情符號圖）。 */
function ShopPic({ x }: { x: ShopItem }) {
  const art = SHOP_ART[x.id];
  return art ? <Sprite name={art} px={x.id === "deco_rainbow" ? 1.6 : 2.4} /> : <Text style={{ fontSize: 38 }}>{x.emoji}</Text>;
}

/** 外觀商店（杜杜龍 2026-12-02）：一列 3 個商品、分類篩選、每天隨機 4～9 折特價；超級管理員點價格可直接改定價。 */
export function Shop({ onChange }: { onChange: () => Promise<void> }) {
  const shop = useData<ShopView>("/farm/shop");
  const [cat, setCat] = useState<ShopCat | "全部">("全部");
  const [catOpen, setCatOpen] = useState(false);
  const [edit, setEdit] = useState<ShopItem | null>(null);
  const [buying, setBuying] = useState<ShopItem | null>(null); // 購買確認視窗（共用 GameDialog）
  const [priceText, setPriceText] = useState("");
  const v = shop.data;
  if (!v) return shop.error ? <Note tone="bad">{shop.error}</Note> : <Loading />;
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      flash(msg);
      celebrate();
      await Promise.all([shop.reload(), onChange()]);
    } catch (e) {
      flashError(e);
    }
  };
  const tap = async (x: ShopItem) => {
    if (x.owned) return flash("已經在你的花園了", "買過的商品會自動出現在所有課程的中央花園");
    if (v.coins < x.price) return flash("金幣不夠", `需要 ${x.price} 枚，你有 ${v.coins} 枚`, true);
    setBuying(x);
  };
  const saveEdit = async (price: number | null) => {
    if (!edit) return;
    try {
      await api("PUT", "/admin/shop/price", { id: edit.id, price });
      flash("已更新定價", price === null ? "已還原預設定價" : `${edit.name}：${price} 枚`);
      setEdit(null);
      await shop.reload();
    } catch (e) {
      flashError(e);
    }
  };
  const list = v.items.filter((x) => (cat === "全部" ? true : x.cat === cat));
  const rows: ShopItem[][] = [];
  for (let i = 0; i < list.length; i += 3) rows.push(list.slice(i, i + 3));
  return (
    <>
      <Dropdown flow label={cat === "全部" ? "全部類別" : cat} value={cat} options={(["全部", ...SHOP_CATS] as const).map((k) => ({ value: k, label: k === "全部" ? "全部類別" : k }))} open={catOpen} onOpenChange={setCatOpen} onPick={(k) => { setCat(k as ShopCat | "全部"); setCatOpen(false); }} />
      {v.canEdit ? <T tiny muted>超級管理員：點商品的價格可以直接修改定價。</T> : null}
      {!list.length ? <Empty title="這個分類沒有商品" /> : null}
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((x) => (
            <View key={x.id} style={{ flex: 1 }}>
              <FarmPanel tone={x.owned ? "gold" : x.discount ? "wood" : "cream"} gap={4} onPress={() => void tap(x)}>
                <View style={{ alignItems: "center", gap: 2 }}>
                  {x.discount ? (
                    <View style={{ position: "absolute", right: -4, top: -4, zIndex: 2, backgroundColor: "#f0453a", borderRadius: 8, borderWidth: 2, borderColor: "#fff", paddingHorizontal: 5 }}>
                      <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{`${x.discount}折`}</Text>
                    </View>
                  ) : null}
                  <View style={{ height: 52, justifyContent: "center" }}><ShopPic x={x} /></View>
                  <GameText size={13}>{x.name}</GameText>
                  {x.owned ? (
                    <Chip tone="ok" label="已在花園" />
                  ) : (
                    <Pressable accessibilityRole={v.canEdit ? "button" : undefined} accessibilityLabel={v.canEdit ? `修改${x.name}的定價` : undefined} disabled={!v.canEdit} onPress={() => { setEdit(x); setPriceText(String(x.basePrice)); }} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 3, minHeight: 28 }}>
                      <Coin size={18} />
                      <GameText size={15}>{x.price}</GameText>
                      {x.discount ? <Text style={{ fontSize: 11, color: "#8a7a6a", textDecorationLine: "line-through", fontWeight: "700" }}>{x.basePrice}</Text> : null}
                      {v.canEdit ? <Mci name="pencil" size={13} color="#6e4f30" /> : null}
                    </Pressable>
                  )}
                  <T tiny muted style={{ textAlign: "center" }}>{x.owned ? "自動套用中" : v.coins >= x.price ? "點一下買下" : "金幣不夠"}</T>
                </View>
              </FarmPanel>
            </View>
          ))}
          {Array.from({ length: 3 - row.length }, (_, k) => <View key={`sp${k}`} style={{ flex: 1 }} />)}
        </View>
      ))}
      <GameDialog
        open={!!buying}
        emoji={buying?.emoji ?? "🛍️"}
        title={`買下「${buying?.name ?? ""}」？`}
        message={buying ? `會用掉 ${buying.price} 枚金幣（不影響成績）。買下後自動放進你所有課程的花園。` : undefined}
        onClose={() => setBuying(null)}
        actions={[
          { label: "買下", onPress: () => { const x = buying; setBuying(null); if (x) void act(() => api("POST", "/farm/shop/buy", { id: x.id }), "買到了！已自動放進所有課程的花園"); } },
          { label: "再想想", onPress: () => setBuying(null), tone: "cancel" },
        ]}
      />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `修改「${edit.name}」定價` : undefined} dirty={!!edit && priceText !== String(edit.basePrice)} footer={<Btn label="儲存定價" onPress={() => void saveEdit(Number(priceText))} disabled={!/^\d{1,4}$/.test(priceText) || Number(priceText) < 1} />}>
        <Field label="定價（枚金幣，1～9999）" value={priceText} onChangeText={(t) => setPriceText(t.replace(/[^\d]/g, ""))} keyboardType="numeric" maxLength={4} />
        <T small muted>今日特價會在這個定價上打折。</T>
        <Btn flex={false} kind="grey" label="還原預設定價" onPress={() => void saveEdit(null)} />
      </Sheet>
    </>
  );
}
