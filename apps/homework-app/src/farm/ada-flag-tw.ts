/** 首頁旗桿上的台灣國旗（只放這一面，不必載入 61 國的國旗資料；圖與 ada-flag-svgs.ts 同源）。 */
import type { Market } from "./ada-flag-data";

export const TW_MARKET: Market = { code: "TW", name: "台灣", svg: "<svg xmlns:xlink=\"http://www.w3.org/1999/xlink\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"-60 -40 240 160\"><rect x=\"-60\" y=\"-40\" width=\"100%\" height=\"100%\" fill=\"#fe0000\"/><rect x=\"-60\" y=\"-40\" width=\"50%\" height=\"50%\" fill=\"#000095\"/><path id=\"four_rays\" d=\"M 8,0 L 0,30 L -8,0 L 0,-30 M 0,8 L 30,0 L 0,-8 L -30,0\" fill=\"#fff\"/><use xlink:href=\"#four_rays\" transform=\"rotate(30)\"/><use xlink:href=\"#four_rays\" transform=\"rotate(60)\"/><circle r=\"17\" fill=\"#000095\"/><circle r=\"15\" fill=\"#fff\"/></svg>", ratio: 1.5, url: "https://www.amway.com.tw" };
