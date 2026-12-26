/** 一組關聯詞的寫法：頓號、逗號、等號、換行都可以隔開，重複的只留一個。 */
export const splitWords = (text: string): string[] => [...new Set(text.split(/[、,，;；=＝\n]+/).map((x) => x.trim().slice(0, 30)).filter(Boolean))].slice(0, 30);
