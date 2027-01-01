/** 看起來隨意、但每次都一樣的數字（0～1）。 */
export const luck = (i: number, k = 12.9898): number => {
  const x = Math.sin((i + 1) * k) * 43758.5453;
  return x - Math.floor(x);
};
