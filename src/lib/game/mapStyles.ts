/**
 * Map display styles. valorant-api.com minimaps are grey floors (luminance ~120-140), white outlines
 * (~255, anti-aliased in between) and olive-tinted bomb sites. "dark" recolours those to a dark teal
 * floor with cyan outlines; it is a view preference and never changes the strat.
 */

export type MapStyle = "classic" | "dark";
export const MAP_STYLES: { value: MapStyle; label: string }[] = [
  { value: "classic", label: "Classic" },
  { value: "dark", label: "Dark" },
];

type RGB = [number, number, number];

const FLOOR_LOW: RGB = [11, 36, 51]; // darkest floor
const FLOOR_HIGH: RGB = [20, 57, 74]; // lighter floor (ramps, props)
const SITE: RGB = [24, 84, 88]; // bomb site areas
const LINE: RGB = [45, 226, 210]; // outlines

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Recolour RGBA pixels in place to the dark style. Alpha is kept, so the map shape is unchanged. */
export function recolorPixelsDark(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = (r + g + b) / 3;
    // Olive site tint: red/green clearly above blue.
    const isSite = (r + g) / 2 - b > 18;
    const base = isSite ? SITE : mix(FLOOR_LOW, FLOOR_HIGH, clamp01((lum - 110) / 40));
    // Bright pixels are outlines; anti-aliased edges blend smoothly.
    const t = clamp01((lum - 150) / 95);
    const [nr, ng, nb] = mix(base, LINE, t * t * (3 - 2 * t));
    data[i] = nr;
    data[i + 1] = ng;
    data[i + 2] = nb;
  }
}

const cache = new WeakMap<HTMLImageElement, Map<MapStyle, HTMLCanvasElement>>();

/**
 * The minimap image drawn in the given style (memoised per image). The source image must be loaded
 * with crossOrigin="anonymous" so its pixels can be read and the result can still be exported.
 */
export function styledMapImage(img: HTMLImageElement, style: MapStyle): CanvasImageSource {
  if (style === "classic") return img;
  let byStyle = cache.get(img);
  if (!byStyle) cache.set(img, (byStyle = new Map()));
  const hit = byStyle.get(style);
  if (hit) return hit;

  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  try {
    const pixels = g.getImageData(0, 0, canvas.width, canvas.height);
    recolorPixelsDark(pixels.data);
    g.putImageData(pixels, 0, 0);
  } catch {
    return img; // pixels unreadable (CORS): fall back to the classic look
  }
  byStyle.set(style, canvas);
  return canvas;
}
