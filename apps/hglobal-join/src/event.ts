/**
 * 活動設定與金額計算（伺服器唯一一份；前台顯示用的數字也由這裡算好送出，不信任前台送來的價格）。
 * 一場活動＝events 一列，菜單、子選項、升級套餐、服務費都放在 config（JSON），以後別種活動報名也能沿用。
 */
export type MenuItem = {
  id: string;
  name: string;
  /** 只在選擇區顯示的括弧備註（例如「素食可」），不寫進點餐紀錄。 */
  note?: string;
  price: number;
  /** 選了這道才出現的子選項（例如「三杯杏鮑菇的高湯選擇」：葷／純素），出現在該列正下方。 */
  choice?: { title: string; options: string[] };
};
export type Upgrade = {
  enabled: boolean;
  price: number;
  title: string; // 是否升級套餐？
  desc: string; // 精緻蛋糕＋飲品
  tag: string; // 清單上的標籤：套餐
  drinkTitle: string; // 選擇套餐飲品
  drinks: string[];
};
export type EventConfig = {
  dateText: string;
  place: string;
  address: string;
  transport: string;
  serviceRate: number;
  menu: MenuItem[];
  upgrade: Upgrade;
};
export type EventRow = { id: string; title: string; config: string; closed: number; notice: string; starts_at: string; hidden: number; created_at: number; updated_at: number };
export type PublicEvent = { id: string; title: string; closed: boolean; notice: string; startsAt: string; hidden: boolean } & EventConfig;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown, max = 1_000_000) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
};
const list = (v: unknown, max: number, each: number) =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\n、,，]/) : [])
    .map((x) => str(x, each))
    .filter(Boolean)
    .filter((x, i, a) => a.indexOf(x) === i)
    .slice(0, max);

/** 把管理員送來（或資料庫讀出）的設定整理成安全、完整的格式。 */
export function cleanConfig(raw: unknown): EventConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const u = (c.upgrade && typeof c.upgrade === "object" ? c.upgrade : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const menu: MenuItem[] = (Array.isArray(c.menu) ? c.menu : [])
    .slice(0, 30)
    .map((m: unknown) => {
      const x = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
      let id = str(x.id, 24).replace(/[^a-zA-Z0-9_-]/g, "");
      if (!id || seen.has(id)) id = "d" + Math.random().toString(36).slice(2, 8);
      seen.add(id);
      const ch = (x.choice && typeof x.choice === "object" ? x.choice : null) as Record<string, unknown> | null;
      const options = ch ? list(ch.options, 8, 12) : [];
      const item: MenuItem = { id, name: str(x.name, 30), price: int(x.price) };
      const note = str(x.note, 20);
      if (note) item.note = note;
      if (options.length) item.choice = { title: str(ch?.title, 30) || `${item.name}的選擇`, options };
      return item;
    })
    .filter((m) => m.name);
  const rate = Number(c.serviceRate);
  return {
    dateText: str(c.dateText, 40),
    place: str(c.place, 40),
    address: str(c.address, 120),
    transport: str(c.transport, 200),
    serviceRate: Number.isFinite(rate) ? Math.min(0.5, Math.max(0, Math.round(rate * 1000) / 1000)) : 0,
    menu,
    upgrade: {
      enabled: u.enabled === true || u.enabled === 1 || u.enabled === "1",
      price: int(u.price, 100_000),
      title: str(u.title, 30) || "是否升級套餐？",
      desc: str(u.desc, 60),
      tag: str(u.tag, 8) || "套餐",
      drinkTitle: str(u.drinkTitle, 30) || "選擇套餐飲品",
      drinks: list(u.drinks, 20, 16),
    },
  };
}

export function parseConfig(json: string): EventConfig {
  try {
    return cleanConfig(JSON.parse(json));
  } catch {
    return cleanConfig({});
  }
}

export function publicEvent(r: EventRow): PublicEvent {
  return { id: r.id, title: r.title, closed: !!r.closed, notice: r.notice, startsAt: r.starts_at, hidden: !!r.hidden, ...parseConfig(r.config) };
}

/** 一份餐點的金額：小計（餐點＋升級）、服務費（四捨五入）、合計。 */
export function amounts(price: number, upgradePrice: number, rate: number) {
  const base = price + upgradePrice;
  const fee = Math.round(base * rate);
  return { base, fee, total: base + fee };
}

/** 子選項的短名稱：「三杯杏鮑菇的高湯選擇」→「高湯」（錯誤訊息、編輯面板用）。 */
export const choiceLabel = (title: string) => title.replace(/^.*的/, "").replace(/選擇$/, "") || title;

export type OrderInput = { name: string; referrer: string; dishId: string; choice: string; upgrade: boolean; drink: string };
export type CheckedOrder = { name: string; referrer: string; dish: MenuItem; choice: string; upgrade: boolean; upgradePrice: number; drink: string; fee: number; total: number };

/** 檢查一筆點餐（伺服器也要擋，不只前台）。回傳錯誤訊息或整理好的資料。 */
export function checkOrder(cfg: EventConfig, body: unknown): { error: string } | CheckedOrder {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const name = str(b.name, 40);
  const referrer = str(b.referrer, 40);
  if (!name) return { error: "請輸入用餐人姓名" };
  if (!referrer) return { error: "請輸入介紹人姓名或勾選「無」" };
  const dish = cfg.menu.find((m) => m.id === b.dishId);
  if (!dish) return { error: "請選擇一項餐點" };
  const choice = dish.choice ? str(b.choice, 12) : "";
  if (dish.choice && !dish.choice.options.includes(choice)) return { error: `請選擇${choiceLabel(dish.choice.title)}：${dish.choice.options.join("或")}` };
  const upgrade = cfg.upgrade.enabled && (b.upgrade === true || b.upgrade === 1);
  const drink = upgrade && cfg.upgrade.drinks.length ? str(b.drink, 16) : "";
  if (upgrade && cfg.upgrade.drinks.length && !cfg.upgrade.drinks.includes(drink)) return { error: "請選擇一種飲品" };
  const upgradePrice = upgrade ? cfg.upgrade.price : 0;
  const { fee, total } = amounts(dish.price, upgradePrice, cfg.serviceRate);
  return { name, referrer, dish, choice, upgrade, upgradePrice, drink, fee, total };
}
