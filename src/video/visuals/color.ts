const HEX = /^#[0-9a-f]{6}$/i;
const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** Mix a 6-digit hex colour towards another one. Other colour formats are returned unchanged. */
export const mixHex = (from: string, to: string, amount: number): string => {
  if (!HEX.test(from) || !HEX.test(to)) return from;
  const target = channels(to);
  return `#${channels(from).map((value, index) => Math.round(value + (target[index] - value) * amount).toString(16).padStart(2, '0')).join('')}`;
};

/** Apply an alpha value to a 6-digit hex colour. Other colour formats are returned unchanged. */
export const withAlpha = (color: string, alpha: number): string =>
  HEX.test(color) ? `rgba(${channels(color).join(',')},${alpha.toFixed(2)})` : color;
