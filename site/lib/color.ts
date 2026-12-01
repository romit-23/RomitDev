/** "#ff4d12" → [1, 0.3, 0.07] */
export const hexToRGB = (hex: string): [number, number, number] => {
  const n = parseInt(hex.trim().replace("#", "").slice(0, 6), 16);
  return Number.isNaN(n) ? [1, 1, 1] : [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
