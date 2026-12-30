/** 教育中心在哪一區：照地址或名稱裡的縣市分。只分四區，縣市一多，標籤就變成一長排。 */
const REGIONS: readonly (readonly [string, RegExp])[] = [
  ["北部", /[臺台]北|新北|基隆|桃園|新竹|宜蘭/],
  ["中部", /苗栗|[臺台]中|彰化|南投|雲林/],
  ["南部", /嘉義|[臺台]南|高雄|屏東/],
  ["東部和離島", /花蓮|[臺台]東|澎湖|金門|馬祖|連江/],
];
export const OTHER_REGION = "其他地區";
export const REGION_NAMES: readonly string[] = [...REGIONS.map(([name]) => name), OTHER_REGION];
/** 先看地址最前面的縣市（路名也可能是「台南路」），沒有地址才看名稱。 */
export function regionOf(address: string, name: string): string {
  const at = address.trim().slice(0, 10);
  return (REGIONS.find(([, r]) => r.test(at)) ?? REGIONS.find(([, r]) => r.test(name)))?.[0] ?? OTHER_REGION;
}
