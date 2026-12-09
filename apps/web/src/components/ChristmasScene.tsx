/**
 * The shared screen's Christmas decoration (DESIGN.md §11.7): gentle
 * snowfall over the page and a row of pines along the bottom edge. Purely
 * decorative, so hidden from assistive tech.
 */

const BASE = 72;
const PINE = {
  dark: '#234431',
  main: '#2f5a40',
  light: '#3f7352',
  red: '#c8343f',
} as const;

/** A three-tier pine silhouette, centred on x, standing on the baseline. */
function pine(x: number, h: number): string {
  const w = h * 0.62;
  const y = (f: number) => (BASE - h * f).toFixed(1);
  const l = (f: number) => (x - w * f).toFixed(1);
  const r = (f: number) => (x + w * f).toFixed(1);
  return [
    `M${x} ${y(1)}`,
    `L${r(0.24)} ${y(0.64)}H${r(0.13)}`,
    `L${r(0.38)} ${y(0.32)}H${r(0.25)}`,
    `L${r(0.5)} ${y(0.08)}H${r(0.07)}V${BASE}H${l(0.07)}V${y(0.08)}`,
    `H${l(0.5)}L${l(0.25)} ${y(0.32)}H${l(0.38)}`,
    `L${l(0.13)} ${y(0.64)}H${l(0.24)}Z`,
  ].join('');
}

/** One 480px-wide tile of trees, repeated across the screen; back row first. */
const TREES: { x: number; h: number; color: string }[] = [
  { x: 40, h: 50, color: PINE.dark },
  { x: 152, h: 58, color: PINE.dark },
  { x: 272, h: 46, color: PINE.dark },
  { x: 392, h: 54, color: PINE.dark },
  { x: 96, h: 70, color: PINE.main },
  { x: 332, h: 66, color: PINE.main },
  { x: 212, h: 34, color: PINE.light },
  { x: 446, h: 40, color: PINE.red },
];

export function ChristmasScene() {
  return (
    <>
      <div className="snowfall" aria-hidden="true" />
      <svg
        aria-hidden="true"
        className="-mx-6 -mb-6 mt-auto block h-[72px] w-[calc(100%+3rem)] shrink-0 lg:-mx-16 lg:-mb-12 lg:w-[calc(100%+8rem)]"
      >
        <defs>
          <pattern id="christmas-pines" width="480" height={BASE} patternUnits="userSpaceOnUse">
            {TREES.map((t) => (
              <path key={t.x} d={pine(t.x, t.h)} fill={t.color} />
            ))}
          </pattern>
        </defs>
        <rect width="100%" height={BASE} fill="url(#christmas-pines)" />
      </svg>
    </>
  );
}
