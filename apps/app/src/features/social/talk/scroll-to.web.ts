/** 把畫面捲到某一塊（nativeID＝那一塊的名字）。通知點進來直接到位，自己按的慢慢捲。 */
export const scrollTo = (id: string, where: "top" | "middle"): void =>
  document.getElementById(id)?.scrollIntoView(where === "top" ? { behavior: "smooth", block: "start" } : { block: "center" });
