/** 國家：會員編號和居住國家用同一張表、同一個順序。 */

/** 國家代碼 → 國際電話區碼（好幾國共用同一個沒關係，這裡只是給人認）。 */
export const CALLING_CODES: Readonly<Record<string, string>> = {
  AD: '376', AE: '971', AF: '93', AG: '1', AI: '1', AL: '355', AM: '374', AO: '244', AR: '54', AS: '1', AT: '43', AU: '61', AW: '297', AZ: '994',
  BA: '387', BB: '1', BD: '880', BE: '32', BF: '226', BG: '359', BH: '973', BI: '257', BJ: '229', BM: '1', BN: '673', BO: '591', BR: '55', BS: '1', BT: '975', BW: '267', BY: '375', BZ: '501',
  CA: '1', CD: '243', CF: '236', CG: '242', CH: '41', CI: '225', CK: '682', CL: '56', CM: '237', CN: '86', CO: '57', CR: '506', CU: '53', CV: '238', CW: '599', CY: '357', CZ: '420',
  DE: '49', DJ: '253', DK: '45', DM: '1', DO: '1', DZ: '213', EC: '593', EE: '372', EG: '20', ER: '291', ES: '34', ET: '251', FI: '358', FJ: '679', FK: '500', FM: '691', FO: '298', FR: '33',
  GA: '241', GB: '44', GD: '1', GE: '995', GF: '594', GG: '44', GH: '233', GI: '350', GL: '299', GM: '220', GN: '224', GP: '590', GQ: '240', GR: '30', GT: '502', GU: '1', GW: '245', GY: '592',
  HK: '852', HN: '504', HR: '385', HT: '509', HU: '36', ID: '62', IE: '353', IL: '972', IM: '44', IN: '91', IQ: '964', IR: '98', IS: '354', IT: '39', JE: '44', JM: '1', JO: '962', JP: '81',
  KE: '254', KG: '996', KH: '855', KI: '686', KM: '269', KN: '1', KP: '850', KR: '82', KW: '965', KY: '1', KZ: '7', LA: '856', LB: '961', LC: '1', LI: '423', LK: '94', LR: '231', LS: '266', LT: '370', LU: '352', LV: '371', LY: '218',
  MA: '212', MC: '377', MD: '373', ME: '382', MG: '261', MH: '692', MK: '389', ML: '223', MM: '95', MN: '976', MO: '853', MP: '1', MQ: '596', MR: '222', MS: '1', MT: '356', MU: '230', MV: '960', MW: '265', MX: '52', MY: '60', MZ: '258',
  NA: '264', NC: '687', NE: '227', NG: '234', NI: '505', NL: '31', NO: '47', NP: '977', NR: '674', NU: '683', NZ: '64', OM: '968', PA: '507', PE: '51', PF: '689', PG: '675', PH: '63', PK: '92', PL: '48', PM: '508', PR: '1', PS: '970', PT: '351', PW: '680', PY: '595',
  QA: '974', RE: '262', RO: '40', RS: '381', RU: '7', RW: '250', SA: '966', SB: '677', SC: '248', SD: '249', SE: '46', SG: '65', SI: '386', SK: '421', SL: '232', SM: '378', SN: '221', SO: '252', SR: '597', SS: '211', ST: '239', SV: '503', SX: '1', SY: '963', SZ: '268',
  TC: '1', TD: '235', TG: '228', TH: '66', TJ: '992', TL: '670', TM: '993', TN: '216', TO: '676', TR: '90', TT: '1', TV: '688', TW: '886', TZ: '255', UA: '380', UG: '256', US: '1', UY: '598', UZ: '998',
  VA: '39', VC: '1', VE: '58', VG: '1', VI: '1', VN: '84', VU: '678', WF: '681', WS: '685', XK: '383', YE: '967', YT: '262', ZA: '27', ZM: '260', ZW: '263',
};

/** 台灣和附近的國家排前面，其他照國際電話區碼。 */
const NEARBY = [
  'TW', 'HK', 'MO', 'CN', 'JP', 'KR', 'KP', 'MN', 'PH', 'VN', 'TH', 'SG', 'MY', 'ID', 'KH', 'LA', 'MM', 'BN', 'TL',
  'IN', 'BD', 'LK', 'NP', 'BT', 'PK', 'MV', 'AU', 'NZ', 'GU', 'MP', 'PG', 'FJ', 'PW', 'FM', 'MH',
];

export type CountryRow = { iso: string; callingCode: string };
/** 會員編號、居住國家可以選的國家，照選單的順序。 */
export function countryRows(): CountryRow[] {
  const rank = new Map(NEARBY.map((iso, index) => [iso, index]));
  return Object.entries(CALLING_CODES)
    .map(([iso, callingCode]) => ({ iso, callingCode }))
    .sort((x, y) => {
      const rx = rank.get(x.iso);
      const ry = rank.get(y.iso);
      if (rx !== undefined || ry !== undefined) return (rx ?? 1e6) - (ry ?? 1e6);
      return Number(x.callingCode) - Number(y.callingCode) || x.iso.localeCompare(y.iso);
    });
}

/** 沒有自己的電話區碼、但國際標準有列的地方（小島、屬地），排在最後。 */
const ALL = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const KNOWN = new Set(ALL);
export const isCountry = (v: unknown): v is string => typeof v === "string" && KNOWN.has(v);

const names = (locale: string): Intl.DisplayNames | null => {
  try {
    return new Intl.DisplayNames([locale], { type: "region" });
  } catch {
    return null;
  }
};
let list: { value: string; label: string }[] | null = null;
/** 居住國家的選項：台灣、附近、其他。名稱用系統內建的中文。 */
export function countryOptions(): { value: string; label: string }[] {
  if (list) return list;
  const zh = names("zh-TW");
  const first = countryRows().map((r) => r.iso);
  const seen = new Set(first);
  list = [...first, ...ALL.filter((c) => !seen.has(c))].map((value) => ({ value, label: zh?.of(value) ?? value }));
  return list;
}
export const countryName = (code: string | null): string | null => (code ? (countryOptions().find((o) => o.value === code)?.label ?? code) : null);
/** 會員編號的國家選項：台灣（TW）+886。 */
export const numberCountries = (): { value: string; label: string }[] => {
  const zh = new Map(countryOptions().map((o) => [o.value, o.label]));
  return countryRows().map((r) => ({ value: r.iso, label: `${zh.get(r.iso) ?? r.iso}（${r.iso}）+${r.callingCode}` }));
};
/** 打代碼、中文名或英文名都認得；認不出來是 null。 */
export function findCountry(text: string): string | null {
  const t = text.normalize("NFKC").trim();
  if (KNOWN.has(t.toUpperCase())) return t.toUpperCase();
  const [low, en] = [t.toLowerCase(), names("en")];
  return t ? (countryOptions().find((o) => o.label.toLowerCase() === low || en?.of(o.value)?.toLowerCase() === low)?.value ?? null) : null;
}
