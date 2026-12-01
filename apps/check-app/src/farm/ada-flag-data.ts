/**
 * 安麗全球市場國旗（杜杜龍 2026-12-02：「美國總部亞達城」風格的交誼廳用，每個國家只出現一次）。
 * 資料來源：安麗全球官網 amwayglobal.com「Select Your Market Site」的市場網站清單（2026-12-02 查）。
 * 順序：美國 > 台灣 > 中國（杜杜龍指定），其餘依地區排列。市場有增減時只改 AMWAY_MARKETS 這一份清單。
 * 國旗圖是 country-flag-icons（MIT 授權）的 SVG 文字；一個國家一個 import，沒用到的國旗不會打包進來。
 */
import US_ from "country-flag-icons/string/3x2/US";
import TW_ from "country-flag-icons/string/3x2/TW";
import CN_ from "country-flag-icons/string/3x2/CN";
import JP_ from "country-flag-icons/string/3x2/JP";
import KR_ from "country-flag-icons/string/3x2/KR";
import TH_ from "country-flag-icons/string/3x2/TH";
import MY_ from "country-flag-icons/string/3x2/MY";
import IN_ from "country-flag-icons/string/3x2/IN";
import VN_ from "country-flag-icons/string/3x2/VN";
import ID_ from "country-flag-icons/string/3x2/ID";
import PH_ from "country-flag-icons/string/3x2/PH";
import SG_ from "country-flag-icons/string/3x2/SG";
import HK_ from "country-flag-icons/string/3x2/HK";
import MN_ from "country-flag-icons/string/3x2/MN";
import KZ_ from "country-flag-icons/string/3x2/KZ";
import UZ_ from "country-flag-icons/string/3x2/UZ";
import AU_ from "country-flag-icons/string/3x2/AU";
import NZ_ from "country-flag-icons/string/3x2/NZ";
import CA_ from "country-flag-icons/string/3x2/CA";
import MX_ from "country-flag-icons/string/3x2/MX";
import BR_ from "country-flag-icons/string/3x2/BR";
import AR_ from "country-flag-icons/string/3x2/AR";
import CL_ from "country-flag-icons/string/3x2/CL";
import CO_ from "country-flag-icons/string/3x2/CO";
import UY_ from "country-flag-icons/string/3x2/UY";
import PA_ from "country-flag-icons/string/3x2/PA";
import CR_ from "country-flag-icons/string/3x2/CR";
import GT_ from "country-flag-icons/string/3x2/GT";
import HN_ from "country-flag-icons/string/3x2/HN";
import SV_ from "country-flag-icons/string/3x2/SV";
import DO_ from "country-flag-icons/string/3x2/DO";
import GB_ from "country-flag-icons/string/3x2/GB";
import IE_ from "country-flag-icons/string/3x2/IE";
import FR_ from "country-flag-icons/string/3x2/FR";
import DE_ from "country-flag-icons/string/3x2/DE";
import AT_ from "country-flag-icons/string/3x2/AT";
import CH_ from "country-flag-icons/string/3x2/CH";
import BE_ from "country-flag-icons/string/3x2/BE";
import NL_ from "country-flag-icons/string/3x2/NL";
import IT_ from "country-flag-icons/string/3x2/IT";
import ES_ from "country-flag-icons/string/3x2/ES";
import PT_ from "country-flag-icons/string/3x2/PT";
import GR_ from "country-flag-icons/string/3x2/GR";
import TR_ from "country-flag-icons/string/3x2/TR";
import DK_ from "country-flag-icons/string/3x2/DK";
import SE_ from "country-flag-icons/string/3x2/SE";
import NO_ from "country-flag-icons/string/3x2/NO";
import FI_ from "country-flag-icons/string/3x2/FI";
import PL_ from "country-flag-icons/string/3x2/PL";
import CZ_ from "country-flag-icons/string/3x2/CZ";
import SK_ from "country-flag-icons/string/3x2/SK";
import HU_ from "country-flag-icons/string/3x2/HU";
import RO_ from "country-flag-icons/string/3x2/RO";
import BG_ from "country-flag-icons/string/3x2/BG";
import HR_ from "country-flag-icons/string/3x2/HR";
import SI_ from "country-flag-icons/string/3x2/SI";
import LT_ from "country-flag-icons/string/3x2/LT";
import LV_ from "country-flag-icons/string/3x2/LV";
import EE_ from "country-flag-icons/string/3x2/EE";
import UA_ from "country-flag-icons/string/3x2/UA";
import ZA_ from "country-flag-icons/string/3x2/ZA";

export type Market = { code: string; name: string; svg: string };
export const AMWAY_MARKETS: Market[] = [
  { code: "US", name: "美國", svg: US_ },
  { code: "TW", name: "台灣", svg: TW_ },
  { code: "CN", name: "中國", svg: CN_ },
  { code: "JP", name: "日本", svg: JP_ },
  { code: "KR", name: "南韓", svg: KR_ },
  { code: "TH", name: "泰國", svg: TH_ },
  { code: "MY", name: "馬來西亞", svg: MY_ },
  { code: "IN", name: "印度", svg: IN_ },
  { code: "VN", name: "越南", svg: VN_ },
  { code: "ID", name: "印尼", svg: ID_ },
  { code: "PH", name: "菲律賓", svg: PH_ },
  { code: "SG", name: "新加坡", svg: SG_ },
  { code: "HK", name: "香港", svg: HK_ },
  { code: "MN", name: "蒙古", svg: MN_ },
  { code: "KZ", name: "哈薩克", svg: KZ_ },
  { code: "UZ", name: "烏茲別克", svg: UZ_ },
  { code: "AU", name: "澳洲", svg: AU_ },
  { code: "NZ", name: "紐西蘭", svg: NZ_ },
  { code: "CA", name: "加拿大", svg: CA_ },
  { code: "MX", name: "墨西哥", svg: MX_ },
  { code: "BR", name: "巴西", svg: BR_ },
  { code: "AR", name: "阿根廷", svg: AR_ },
  { code: "CL", name: "智利", svg: CL_ },
  { code: "CO", name: "哥倫比亞", svg: CO_ },
  { code: "UY", name: "烏拉圭", svg: UY_ },
  { code: "PA", name: "巴拿馬", svg: PA_ },
  { code: "CR", name: "哥斯大黎加", svg: CR_ },
  { code: "GT", name: "瓜地馬拉", svg: GT_ },
  { code: "HN", name: "宏都拉斯", svg: HN_ },
  { code: "SV", name: "薩爾瓦多", svg: SV_ },
  { code: "DO", name: "多明尼加", svg: DO_ },
  { code: "GB", name: "英國", svg: GB_ },
  { code: "IE", name: "愛爾蘭", svg: IE_ },
  { code: "FR", name: "法國", svg: FR_ },
  { code: "DE", name: "德國", svg: DE_ },
  { code: "AT", name: "奧地利", svg: AT_ },
  { code: "CH", name: "瑞士", svg: CH_ },
  { code: "BE", name: "比利時", svg: BE_ },
  { code: "NL", name: "荷蘭", svg: NL_ },
  { code: "IT", name: "義大利", svg: IT_ },
  { code: "ES", name: "西班牙", svg: ES_ },
  { code: "PT", name: "葡萄牙", svg: PT_ },
  { code: "GR", name: "希臘", svg: GR_ },
  { code: "TR", name: "土耳其", svg: TR_ },
  { code: "DK", name: "丹麥", svg: DK_ },
  { code: "SE", name: "瑞典", svg: SE_ },
  { code: "NO", name: "挪威", svg: NO_ },
  { code: "FI", name: "芬蘭", svg: FI_ },
  { code: "PL", name: "波蘭", svg: PL_ },
  { code: "CZ", name: "捷克", svg: CZ_ },
  { code: "SK", name: "斯洛伐克", svg: SK_ },
  { code: "HU", name: "匈牙利", svg: HU_ },
  { code: "RO", name: "羅馬尼亞", svg: RO_ },
  { code: "BG", name: "保加利亞", svg: BG_ },
  { code: "HR", name: "克羅埃西亞", svg: HR_ },
  { code: "SI", name: "斯洛維尼亞", svg: SI_ },
  { code: "LT", name: "立陶宛", svg: LT_ },
  { code: "LV", name: "拉脫維亞", svg: LV_ },
  { code: "EE", name: "愛沙尼亞", svg: EE_ },
  { code: "UA", name: "烏克蘭", svg: UA_ },
  { code: "ZA", name: "南非", svg: ZA_ },
];
