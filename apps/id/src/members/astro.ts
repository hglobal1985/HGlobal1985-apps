/** 從生日算出來的：星座、生命靈數九宮格。不另外存；生日隱藏，這些就跟著隱藏。 */

const SIGNS: [number, number, string][] = [
  // [月份, 上一個星座在這個月的最後一天, 那天以後的星座]
  [1, 19, "水瓶座"],
  [2, 18, "雙魚座"],
  [3, 20, "牡羊座"],
  [4, 19, "金牛座"],
  [5, 20, "雙子座"],
  [6, 21, "巨蟹座"],
  [7, 22, "獅子座"],
  [8, 22, "處女座"],
  [9, 22, "天秤座"],
  [10, 23, "天蠍座"],
  [11, 22, "射手座"],
  [12, 21, "摩羯座"],
];

/** YYYY-MM-DD 的星座。 */
export function zodiacSign(date: string): string | null {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const entry = SIGNS[month - 1];
  if (!entry) return null;
  if (day > entry[1]) return entry[2];
  // 還沒過那一天：是上個月開始的那個星座
  return (SIGNS[(month + 10) % 12] as [number, number, string])[2];
}

// ── 生命靈數九宮格 ──

const digitSum = (n: number) => String(n).split("").reduce((sum, d) => sum + Number(d), 0);
const toDigit = (n: number): number => {
  let v = n;
  while (v >= 10) v = digitSum(v);
  return v;
};

export type Rings = {
  /** 黑圈：這個數字在出生年月日裡出現幾次。 */
  black: number;
  /** 黃圈：生日數（日加到剩一位）。 */
  birthday: boolean;
  /** 紫圈：星座數。 */
  zodiac: boolean;
  /** 綠圈：在天賦數裡出現幾次。 */
  talent: number;
  /** 紅色三角形：加總命數。 */
  life: boolean;
};

export type LifeChart = {
  zodiac_name: string;
  zodiac_number: number;
  birthday_number: number;
  talent_numbers: number[];
  life_number: number;
  /** 0～9 每個數字上的圈（0 排在最下面一列 9 的右邊）。 */
  rings: Record<number, Rings>;
  /** 主線：九宮格裡三個數字都有標到的直線、橫線、斜線；最下面 3-6-9 遇到 0 也有標就連到 0。 */
  lines: number[][];
  /** 副線：中間那圈兩個都有標到的短斜線（畫虛線）。 */
  sub_lines: [number, number][];
};

const GRID_LINES: readonly [number, number, number][] = [
  [1, 2, 3], [4, 5, 6], [7, 8, 9], [1, 4, 7], [2, 5, 8], [3, 6, 9], [1, 5, 9], [3, 5, 7],
];

const SUB_LINES: readonly [number, number][] = [[2, 4], [4, 8], [8, 6], [6, 2]];

const ZODIAC_ORDER = ["牡羊座", "金牛座", "雙子座", "巨蟹座", "獅子座", "處女座", "天秤座", "天蠍座", "射手座", "摩羯座", "水瓶座", "雙魚座"];

/** 出生年月日每一位加起來，一直加到剩一位。 */
export function lifeChartOf(birthday: string): LifeChart | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return null;
  const sign = zodiacSign(birthday);
  if (!sign) return null;
  const digits = birthday.replace(/-/g, "").split("").map(Number);
  let sum = digits.reduce((a, b) => a + b, 0);
  const talent: number[] = [];
  while (sum >= 10) {
    talent.push(sum);
    sum = digitSum(sum);
  }
  const zodiacNumber = toDigit(ZODIAC_ORDER.indexOf(sign) + 1);
  const birthdayNumber = toDigit(Number(birthday.slice(8, 10)));
  const rings: Record<number, Rings> = {};
  for (let d = 0; d <= 9; d++) rings[d] = { black: 0, birthday: d === birthdayNumber, zodiac: d === zodiacNumber, talent: 0, life: d === sum };
  for (const d of digits) (rings[d] as Rings).black += 1;
  for (const t of talent) for (const ch of String(t)) (rings[Number(ch)] as Rings).talent += 1;
  // 有圈，或它就是加總命數（只有三角形），都算有標到，連線要算進去
  const marked = (n: number) => { const r = rings[n] as Rings; return r.black > 0 || r.birthday || r.zodiac || r.talent > 0 || r.life; };
  const lines = GRID_LINES.filter((l) => l.every(marked)).map((l) => (l[0] === 3 && l[2] === 9 && marked(0) ? [3, 6, 9, 0] : [...l]));
  const sub_lines = SUB_LINES.filter((l) => l.every(marked)).map((l) => [...l] as [number, number]);
  return { zodiac_name: sign, zodiac_number: zodiacNumber, birthday_number: birthdayNumber, talent_numbers: talent, life_number: sum, rings, lines, sub_lines };
}
