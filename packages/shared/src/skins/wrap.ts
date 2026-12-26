/** 自己畫的向量小圖共用的外框：撐滿放它的那一格。 */
export const wrap = (w: number, h: number, body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" style="display:block;overflow:visible">${body}</svg>`;
