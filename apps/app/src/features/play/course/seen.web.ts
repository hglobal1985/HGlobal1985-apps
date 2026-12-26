/** 現在畫面上看到哪一堂：按「編輯」時帶過去，打開就停在同一堂。還在最上面就不帶。 */
export function seenLesson(): string | null {
  const rows = [...document.querySelectorAll<HTMLElement>("[data-lesson]")].filter((x) => x.offsetHeight > 0);
  const top = rows[0]?.getBoundingClientRect().top;
  if (top === undefined || top > innerHeight * 0.4) return null;
  return rows.find((x) => x.getBoundingClientRect().top > innerHeight * 0.35)?.dataset.lesson ?? rows.at(-1)!.dataset.lesson ?? null;
}
