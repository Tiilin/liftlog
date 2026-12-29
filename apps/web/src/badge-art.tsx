import { useId, type ReactNode } from "react";

/**
 * Illustrated art for rewards: achievement badges, per-workout volume tiers and the friend
 * streak flame. Deliberately richer than the line icons in `icons.tsx` (colour, gradients,
 * highlights) so earning something feels like a reward. Hand-drawn inline SVG on a 64×64 grid:
 * no image requests, identical on every platform, part of the precached app shell.
 */

export type BadgeTier = "bronze" | "silver" | "gold";

/** Resolves a gradient name to a `url(#…)` scoped to one <svg>, so ids never clash or dangle. */
type G = (name: string) => string;

const W = "#fff";
const INK = "#1f2937";
const GLASS = "#cfe3ff";
const hl = { stroke: W, strokeOpacity: 0.45, strokeWidth: 3, strokeLinecap: "round", fill: "none" } as const;

function starPath(cx: number, cy: number, R: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 ? r : R;
    pts.push(`${(cx + d * Math.cos(a)).toFixed(1)} ${(cy + d * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}

const wheel = (cx: number, cy = 46) => (
  <>
    <circle cx={cx} cy={cy} r={6.5} fill={INK} />
    <circle cx={cx} cy={cy} r={2.8} fill="#9ca3af" />
  </>
);

const calendar = (n: number) => (g: G) => (
  <>
    <rect x={10} y={14} width={44} height={42} rx={7} fill={W} />
    <path d="M17 14H47A7 7 0 0 1 54 21V27H10V21A7 7 0 0 1 17 14Z" fill={g("red")} />
    <rect x={19} y={8} width={5} height={12} rx={2.5} fill="#374151" />
    <rect x={40} y={8} width={5} height={12} rx={2.5} fill="#374151" />
    <text x={32} y={50} textAnchor="middle" fontFamily="system-ui,-apple-system,sans-serif" fontWeight={800} fontSize={20} fill={INK}>
      {n}
    </text>
  </>
);

const medal = (tier: BadgeTier) => (g: G) => (
  <>
    <path d="M18 4H29L36 26H26Z" fill="#2563eb" />
    <path d="M46 4H35L28 26H38Z" fill="#ef4444" />
    <circle cx={32} cy={40} r={17} fill={g(tier)} />
    <circle cx={32} cy={40} r={12} fill="none" stroke={W} strokeOpacity={0.45} strokeWidth={2} />
    <path d={starPath(32, 40.5, 7.5, 3.4)} fill={W} fillOpacity={0.85} />
  </>
);

/** A cup with what it was won for on the front. */
const cup = (emblem: ReactNode) => (g: G) => (
  <>
    <path d="M18 14H9C9 26 13 32 21 33M46 14H55C55 26 51 32 43 33" stroke="#e7a414" strokeWidth={4} strokeLinecap="round" fill="none" />
    <path d="M15 7H49V26C49 37 42 44 32 44C22 44 15 37 15 26Z" fill={g("gold")} />
    <rect x={28} y={43} width={8} height={7} fill="#d99312" />
    <rect x={18} y={49} width={28} height={9} rx={3} fill={g("wood")} />
    <circle cx={32} cy={24} r={13} fill="#fff7d6" />
    {emblem}
    <path d="M19 12V26" {...hl} strokeOpacity={0.7} />
  </>
);
const miniCup = (x: number, y: number, k: number, fill: string) => (
  <g transform={`translate(${x} ${y}) scale(${k})`}>
    <path d="M-9 -12H-15C-15 -3 -12 1 -7 1M9 -12H15C15 -3 12 1 7 1" stroke={fill} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    <path d="M-11 -17H11V-4C11 4 6 8 0 8C-6 8 -11 4 -11 -4Z" fill={fill} />
    <rect x={-2.5} y={7} width={5} height={6} fill={fill} />
    <rect x={-10} y={12} width={20} height={6} rx={2} fill="#7a4a12" />
    <path d="M-7 -13V-4" {...hl} strokeOpacity={0.7} />
  </g>
);

const ART = {
  "cup-weight": cup(
    <>
      <circle cx={32} cy={24} r={10} fill="#d42a1f" />
      <circle cx={32} cy={24} r={6.5} fill="none" stroke={W} strokeOpacity={0.6} strokeWidth={1.5} />
      <circle cx={32} cy={24} r={2.8} fill={W} />
    </>,
  ),
  "cup-volume": cup(
    <>
      <rect x={23} y={25} width={5} height={7} rx={1.2} fill="#5b9dff" />
      <rect x={29.5} y={20} width={5} height={12} rx={1.2} fill="#2563eb" />
      <rect x={36} y={15} width={5} height={17} rx={1.2} fill="#1d4fd8" />
    </>,
  ),
  "cup-reps": cup(<path d="M23 24A9 9 0 0 1 39 18.5M39.5 13V19.500H33M41 24A9 9 0 0 1 25 29.500M24.5 35V28.500H31" stroke="#15803d" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />),
  "cup-full": (g: G) => (
    <>
      {cup(<path d="M25 24L30 29.500L39.5 18.5" stroke="#15803d" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />)(g)}
      <path d={starPath(9, 46, 6, 2.6)} fill="#d42a1f" />
      <path d={starPath(55, 46, 6, 2.6)} fill="#2563eb" />
    </>
  ),
  cups: (g: G) => (
    <>
      {miniCup(14, 38, 0.8, g("silver"))}
      {miniCup(50, 38, 0.8, g("bronze"))}
      {miniCup(32, 32, 1.25, g("gold"))}
    </>
  ),
  "step-up": (g: G) => (
    <>
      <rect x={5} y={44} width={16} height={14} rx={2.5} fill={g("teal")} />
      <rect x={23} y={35} width={16} height={23} rx={2.5} fill={g("blue")} />
      <rect x={41} y={25} width={16} height={33} rx={2.5} fill={g("purple")} />
      <path d="M8 34L42 9" stroke="#f59e0b" strokeWidth={5} strokeLinecap="round" />
      <path d="M31 6L46 6L42 20" stroke="#f59e0b" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
  party: (g: G) => (
    <>
      <path d="M30 22C30 15 36 12 38 5" stroke="#a855f7" strokeWidth={3} strokeLinecap="round" fill="none" />
      <path d="M40 34C46 29 52 34 58 27" stroke="#3b82f6" strokeWidth={3} strokeLinecap="round" fill="none" />
      <circle cx={46} cy={13} r={3} fill="#ef4444" />
      <circle cx={55} cy={45} r={2.6} fill="#f59e0b" />
      <circle cx={24} cy={12} r={2.2} fill="#ec4899" />
      <rect x={50} y={18} width={4} height={7} rx={1} fill="#22c55e" transform="rotate(25 52 21)" />
      <path d="M8 57L21 23L43 45Z" fill={g("gold")} />
      <path d="M13.4 43L23.8 53.4M16.8 34L33.6 49.4" stroke="#c2410c" strokeWidth={3.2} strokeLinecap="round" />
      <path d="M21 23L43 45" stroke="#fde68a" strokeWidth={3.5} strokeLinecap="round" />
    </>
  ),
  kettlebell: (g: G) => (
    <>
      <path d="M21 30C18 13 46 13 43 30" stroke="#4b5563" strokeWidth={6} strokeLinecap="round" fill="none" />
      <circle cx={32} cy={40} r={17} fill={g("iron")} stroke="#6b7280" strokeWidth={1.2} />
      <rect x={20} y={51} width={24} height={6} rx={3} fill="#111827" />
      <path d="M20 37C21 32 24 29 28 27.5" {...hl} strokeOpacity={0.3} />
      <text x={32} y={45} textAnchor="middle" fontFamily="system-ui,-apple-system,sans-serif" fontWeight={800} fontSize={12} fill="#fbbf24">
        16
      </text>
    </>
  ),
  barbell: (g: G) => (
    <>
      <rect x={3} y={30} width={58} height={4} rx={2} fill="#9ca3af" />
      <rect x={9} y={15} width={8} height={34} rx={2} fill={g("red")} />
      <rect x={17} y={20} width={5} height={24} rx={1.5} fill={g("blue")} />
      <rect x={47} y={15} width={8} height={34} rx={2} fill={g("red")} />
      <rect x={42} y={20} width={5} height={24} rx={1.5} fill={g("blue")} />
      <rect x={23} y={27} width={3} height={10} rx={1} fill="#6b7280" />
      <rect x={38} y={27} width={3} height={10} rx={1} fill="#6b7280" />
      <path d="M12 19V45M50 19V45" {...hl} strokeWidth={1.8} />
    </>
  ),
  "medal-bronze": medal("bronze"),
  "medal-silver": medal("silver"),
  "medal-gold": medal("gold"),
  crown: (g: G) => (
    <>
      <path d="M10 46L8 20L21 32L32 12L43 32L56 20L54 46Z" fill={g("gold")} />
      <rect x={9} y={44} width={46} height={10} rx={2.5} fill="#d99312" />
      <circle cx={8} cy={19} r={3.2} fill="#fde68a" />
      <circle cx={32} cy={11} r={3.2} fill="#fde68a" />
      <circle cx={56} cy={19} r={3.2} fill="#fde68a" />
      <circle cx={32} cy={49} r={3} fill="#ef4444" />
      <circle cx={20} cy={49} r={2.5} fill="#3b82f6" />
      <circle cx={44} cy={49} r={2.5} fill="#22c55e" />
      <path d="M15 40L14 27" {...hl} />
    </>
  ),
  flame: (g: G) => (
    <>
      <path d="M32 6C36 16 48 22 48 38C48 50 40 58 32 58C24 58 16 50 16 38C16 30 20 25 24 21C24 28 27 31 29 31C27 22 29 13 32 6Z" fill={g("flame")} />
      <path d="M32 30C35 36 40 39 40 46C40 52 36 56 32 56C28 56 24 52 24 46C24 41 28 38 32 30Z" fill="#ffe27a" />
      <path d="M22 30C20 34 20 40 22 44" {...hl} />
    </>
  ),
  "calendar-4": calendar(4),
  "calendar-12": calendar(12),
  bolt: (g: G) => (
    <>
      <path d="M37 4L14 36H30L26 60L50 26H34Z" fill={g("yellow")} stroke="#d97706" strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M34 11L21 31" {...hl} strokeOpacity={0.6} />
    </>
  ),
  trophy: (g: G) => (
    <>
      <path d="M21 15H13C13 24 16 29 22 30M43 15H51C51 24 48 29 42 30" stroke="#e7a414" strokeWidth={3.5} strokeLinecap="round" fill="none" />
      <path d="M20 10H44V26C44 34 38 40 32 40C26 40 20 34 20 26Z" fill={g("gold")} />
      <rect x={29} y={39} width={6} height={8} fill="#d99312" />
      <rect x={21} y={47} width={22} height={7} rx={2.5} fill="#7a4a12" />
      <path d="M25 14V25C25 29 27 32 29 33" {...hl} strokeOpacity={0.6} />
    </>
  ),
  car: (g: G) => (
    <>
      <path d="M8 40V34C8 31 10 30 13 29L20 20C21 19 23 18 25 18H40C42 18 44 19 45 21L50 29C54 30 56 32 56 35V40C56 42 55 43 53 43H11C9 43 8 42 8 40Z" fill={g("red")} />
      <path d="M23 22H31V29H18ZM34 22H41L46 29H34Z" fill={GLASS} />
      <rect x={50} y={32} width={5} height={3} rx={1.5} fill="#ffe27a" />
      <path d="M12 34H52" {...hl} strokeWidth={2} strokeOpacity={0.35} />
      {wheel(19, 43)}
      {wheel(45, 43)}
    </>
  ),
  elephant: (g: G) => (
    <>
      <rect x={35} y={42} width={7} height={13} rx={3.5} fill="#717c8b" />
      <rect x={47} y={42} width={7} height={13} rx={3.5} fill="#717c8b" />
      <path d="M54 33C58 35 58 40 57 43" stroke="#8a95a5" strokeWidth={2.5} strokeLinecap="round" fill="none" />
      <ellipse cx={38} cy={35} rx={18} ry={13} fill={g("grey")} />
      <rect x={27} y={42} width={7.5} height={14} rx={3.7} fill="#99a3b1" />
      <rect x={41} y={43} width={7.5} height={13} rx={3.7} fill="#99a3b1" />
      <circle cx={20} cy={29} r={11.5} fill={g("grey")} />
      <path d="M10 31C5 37 5 46 9 51" stroke="#a7b0bd" strokeWidth={5.5} strokeLinecap="round" fill="none" />
      <path d="M22 19C31 16 35 25 33 33C31 38 25 38 23 34Z" fill="#8792a3" />
      <path d="M25 22C29 22 31 27 30 31" stroke="#f9a8d4" strokeOpacity={0.7} strokeWidth={2.5} strokeLinecap="round" fill="none" />
      <path d="M12 37C12 41 14 43 18 43" stroke="#fffdf5" strokeWidth={2.8} strokeLinecap="round" fill="none" />
      <circle cx={16} cy={27} r={1.9} fill={INK} />
    </>
  ),
  truck: (g: G) => (
    <>
      <rect x={4} y={14} width={36} height={30} rx={3} fill={g("orange")} />
      <path d="M11 19V39M18 19V39M25 19V39M32 19V39" stroke={W} strokeOpacity={0.3} strokeWidth={2} strokeLinecap="round" />
      <path d="M41 23H50C52 23 53 24 54 26L59 34V44H41Z" fill={g("red")} />
      <path d="M44 26H50L55 33H44Z" fill={GLASS} />
      <rect x={4} y={42} width={56} height={4} rx={1} fill="#374151" />
      {wheel(13, 47)}
      {wheel(27, 47)}
      {wheel(51, 47)}
    </>
  ),
  whale: (g: G) => (
    <>
      <path d="M22 14C20 10 18 8 14 8M22 14C22 9 23 6 26 4M22 14C25 10 28 9 32 10" stroke="#93c5fd" strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <path d="M8 34C8 22 22 17 34 18C44 19 50 26 52 32L58 23C61 30 61 37 56 41L52 39C48 48 36 52 24 50C14 48 8 42 8 34Z" fill={g("blue")} />
      <path d="M11 39C17 47 34 50 47 43C38 46 22 46 11 39Z" fill="#dbeafe" />
      <path d="M30 38C33 42 36 43 40 42" stroke="#1e40af" strokeWidth={2.5} strokeLinecap="round" fill="none" />
      <path d="M16 26C20 22 26 20 31 21" {...hl} strokeWidth={2.6} />
      <circle cx={20} cy={32} r={2.1} fill="#0f172a" />
    </>
  ),
  tower: (g: G) => (
    <>
      <path d="M32 3V14" stroke="#9ca3af" strokeWidth={2} strokeLinecap="round" />
      <circle cx={32} cy={4} r={2.2} fill="#fbbf24" />
      <path d="M21 58L29.5 14H34.5L43 58H36.5Q32 45 27.5 58Z" fill={g("red")} />
      <rect x={23} y={39} width={18} height={3.5} rx={1} fill={W} />
      <rect x={26.5} y={25} width={11} height={3} rx={1} fill={W} />
      <path d="M30 17L28 30" {...hl} strokeWidth={1.8} />
    </>
  ),
  "chart-up": () => (
    <>
      <rect x={8} y={10} width={48} height={44} rx={6} fill={W} />
      <rect x={15} y={38} width={7} height={10} rx={1.5} fill="#93c5fd" />
      <rect x={27} y={31} width={7} height={17} rx={1.5} fill="#60a5fa" />
      <rect x={39} y={23} width={7} height={25} rx={1.5} fill="#3b82f6" />
      <path d="M14 33L26 23L34 27L49 15" stroke="#16a34a" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M42 14H50V22" stroke="#16a34a" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
  rocket: (g: G) => (
    <>
      <path d="M24 46C24 54 28 58 32 62C36 58 40 54 40 46Z" fill={g("flame")} />
      <path d="M28 46C28 51 30 54 32 56C34 54 36 51 36 46Z" fill="#ffe27a" />
      <path d="M20 34L12 46V51L21 46ZM44 34L52 46V51L43 46Z" fill={g("red")} />
      <path d="M32 6C40 12 44 22 44 34V46H20V34C20 22 24 12 32 6Z" fill="#eef1f5" />
      <path d="M38 14C41 20 42 27 42 34V46H44V34C44 24 41 16 38 14Z" fill="#c9d0da" />
      <path d="M32 6C36 9 39 13 40.5 17H23.5C25 13 28 9 32 6Z" fill={g("red")} />
      <circle cx={32} cy={28} r={5.5} fill="#3b82f6" stroke="#1e3a8a" strokeWidth={2.5} />
      <circle cx={30.5} cy={26.5} r={1.6} fill={W} fillOpacity={0.8} />
    </>
  ),
  star: (g: G) => (
    <>
      <path d={starPath(30, 35, 24, 11)} fill={g("gold")} stroke="#d99312" strokeWidth={2} strokeLinejoin="round" />
      <path d="M53 4L55 10L61 12L55 14L53 20L51 14L45 12L51 10Z" fill="#fde68a" />
      <path d="M22 26L26 25" {...hl} strokeOpacity={0.7} />
    </>
  ),
  stopwatch: (g: G) => (
    <>
      <rect x={28} y={4} width={8} height={6} rx={2} fill="#ef4444" />
      <rect x={30} y={9} width={4} height={6} fill="#9ca3af" />
      <rect x={45} y={11} width={6} height={5} rx={1.5} fill="#9ca3af" transform="rotate(45 48 13.5)" />
      <circle cx={32} cy={37} r={22} fill={g("red")} />
      <circle cx={32} cy={37} r={17} fill={W} />
      <path d="M32 37V20A17 17 0 0 1 46.7 28.5Z" fill="#fecaca" />
      <path d="M32 22V24M47 37H45M32 52V50M17 37H19" stroke="#9ca3af" strokeWidth={2} strokeLinecap="round" />
      <path d="M32 37V26" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <path d="M32 37L40 42" stroke="#ef4444" strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={32} cy={37} r={2.5} fill={INK} />
    </>
  ),
  hourglass: (g: G) => (
    <>
      <path d="M21 12H43C43 22 35 28 35 32C35 36 43 42 43 52H21C21 42 29 36 29 32C29 28 21 22 21 12Z" fill="#e0f2fe" stroke="#93c5fd" strokeWidth={1.5} />
      <path d="M24 18H40C39 23 34 27 32 30C30 27 25 23 24 18Z" fill={g("sand")} />
      <path d="M23 51C24 45 28 42 32 41C36 42 40 45 41 51Z" fill={g("sand")} />
      <path d="M32 30V41" stroke="#f59e0b" strokeWidth={1.5} />
      <rect x={16} y={12} width={3.5} height={40} fill="#92400e" />
      <rect x={44.5} y={12} width={3.5} height={40} fill="#92400e" />
      <rect x={13} y={6} width={38} height={6} rx={3} fill={g("wood")} />
      <rect x={13} y={52} width={38} height={6} rx={3} fill={g("wood")} />
    </>
  ),
  clock: (g: G) => (
    <>
      <path d="M12 54V30C12 16 22 8 32 8C42 8 52 16 52 30V54Z" fill={g("wood")} />
      <rect x={8} y={51} width={48} height={7} rx={2} fill="#78350f" />
      <circle cx={32} cy={30} r={14} fill="#fffbeb" stroke="#fbbf24" strokeWidth={2.5} />
      <path d="M32 19V20.5M43 30H41.5M32 41V39.5M21 30H22.5" stroke="#b45309" strokeWidth={2} strokeLinecap="round" />
      <path d="M32 30V22M32 30L38 33" stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={32} cy={30} r={2} fill={INK} />
      <path d="M17 28C17 20 22 14 28 12" {...hl} strokeOpacity={0.3} />
    </>
  ),
  puzzle: (g: G) => (
    <>
      <path d="M14 20H26C26 13 38 13 38 20H50V32C57 32 57 44 50 44V56H38C38 50 26 50 26 56H14V44C20 44 20 32 14 32Z" fill={g("purple")} />
      <path d="M18 25H23M18 25V29" {...hl} />
    </>
  ),
  map: () => (
    <>
      <path d="M8 14L24 8V50L8 56Z" fill="#86efac" />
      <path d="M24 8L40 14V56L24 50Z" fill="#bbf7d0" />
      <path d="M40 14L56 8V50L40 56Z" fill="#86efac" />
      <path d="M8 42C18 37 22 45 32 41S48 31 56 35" stroke="#60a5fa" strokeWidth={3} fill="none" />
      <path d="M14 26C22 30 30 20 38 28" stroke="#ef4444" strokeWidth={2} strokeDasharray="3 3" strokeLinecap="round" fill="none" />
      <path d="M43 20C43 14 53 14 53 20C53 25 48 30 48 30C48 30 43 25 43 20Z" fill="#ef4444" />
      <circle cx={48} cy={20} r={1.8} fill={W} />
    </>
  ),
  compass: (g: G) => (
    <>
      <circle cx={32} cy={32} r={25} fill={g("gold")} />
      <circle cx={32} cy={32} r={20} fill="#fffbeb" />
      <path d="M32 14V17M50 32H47M32 50V47M14 32H17" stroke="#b45309" strokeWidth={2} strokeLinecap="round" />
      <path d="M32 16L37.5 32H26.5Z" fill="#ef4444" />
      <path d="M32 48L37.5 32H26.5Z" fill="#9ca3af" />
      <circle cx={32} cy={32} r={3} fill="#374151" />
      <path d="M14 24A20 20 0 0 1 26 12" {...hl} strokeOpacity={0.5} />
    </>
  ),
  sunrise: (g: G) => (
    <>
      <path d="M32 16V8M15 29L9.5 24M49 29L54.5 24M22 20L19 14M42 20L45 14" stroke="#f59e0b" strokeWidth={3} strokeLinecap="round" />
      <path d="M13 46A19 19 0 0 1 51 46Z" fill={g("sun")} />
      <path d="M4 47C16 39 26 43 34 47C42 41 54 41 60 47V56H4Z" fill={g("green")} />
    </>
  ),
  owl: (g: G) => (
    <>
      <circle cx={48} cy={14} r={9} fill="#fde68a" />
      <path d="M16 18L13 7L25 13ZM48 18L51 7L39 13Z" fill="#6b4226" />
      <path d="M14 30C14 16 22 10 32 10C42 10 50 16 50 30V44C50 54 42 58 32 58C22 58 14 54 14 44Z" fill={g("brown")} />
      <path d="M22 41C22 35 42 35 42 41C42 50 38 55 32 55C26 55 22 50 22 41Z" fill="#f5deb3" />
      <path d="M27 43L29 45L31 43M33 43L35 45L37 43M30 48L32 50L34 48" stroke="#c4a27a" strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <circle cx={24} cy={27} r={7} fill={W} />
      <circle cx={40} cy={27} r={7} fill={W} />
      <circle cx={24} cy={27} r={3.6} fill={INK} />
      <circle cx={40} cy={27} r={3.6} fill={INK} />
      <circle cx={25.2} cy={25.8} r={1.1} fill={W} />
      <circle cx={41.2} cy={25.8} r={1.1} fill={W} />
      <path d="M29.5 32H34.5L32 37Z" fill="#f59e0b" />
    </>
  ),
  sofa: (g: G) => (
    <>
      <rect x={10} y={16} width={44} height={22} rx={6} fill={g("teal")} />
      <rect x={15} y={20} width={16} height={14} rx={4} fill="#5eead4" fillOpacity={0.55} />
      <rect x={33} y={20} width={16} height={14} rx={4} fill="#5eead4" fillOpacity={0.55} />
      <rect x={12} y={34} width={40} height={12} rx={3} fill="#14b8a6" />
      <rect x={4} y={28} width={12} height={20} rx={5} fill="#0d9488" />
      <rect x={48} y={28} width={12} height={20} rx={5} fill="#0d9488" />
      <rect x={8} y={48} width={4} height={6} rx={1} fill="#78350f" />
      <rect x={52} y={48} width={4} height={6} rx={1} fill="#78350f" />
      <path d="M8 32V42" {...hl} strokeWidth={2} strokeOpacity={0.35} />
    </>
  ),
  wave: (g: G) => (
    <>
      <path d="M4 56V44C8 28 20 14 36 14C50 14 58 24 58 34C58 42 52 46 46 46C40 46 37 41 40 36C34 36 30 42 31 48C32 53 36 56 40 56Z" fill={g("blue")} />
      <path d="M36 14C50 14 58 24 58 34" stroke="#e0f2fe" strokeWidth={4} strokeLinecap="round" fill="none" />
      <path d="M10 46C13 36 20 26 30 22" {...hl} strokeOpacity={0.35} />
      <circle cx={52} cy={50} r={2.2} fill="#bfdbfe" />
      <circle cx={58} cy={45} r={1.6} fill="#bfdbfe" />
    </>
  ),
  plane: (g: G) => (
    <>
      <path d="M26 30L12 10H19L42 30Z" fill={g("grey")} />
      <path d="M10 34L3 18H10L20 30Z" fill={g("red")} />
      <path d="M8 31H48C55 31 61 35 61 38.5C61 42 55 44 48 44H20C13 44 8 39 8 31Z" fill="#f1f5f9" />
      <path d="M10 38C12 42 16 44 20 44H48C55 44 61 42 61 38.5Z" fill={g("blue")} />
      <path d="M36 40L18 60H26L48 40Z" fill={g("grey")} />
      <path d="M52 33H56C58 34 59 35.5 59.5 37H52Z" fill="#334155" />
      {[20, 26, 32, 38, 44].map((x) => <circle key={x} cx={x} cy={35.5} r={1.6} fill="#334155" />)}
    </>
  ),
  comet: (g: G) => (
    <>
      <path d="M4 10L36 32L30 42Z" fill="#fdba74" fillOpacity={0.8} />
      <path d="M20 4L46 30L36 38Z" fill="#fde047" fillOpacity={0.9} />
      <path d="M4 30L30 38L30 50Z" fill="#fb7185" fillOpacity={0.8} />
      <circle cx={42} cy={42} r={16} fill={g("orange")} />
      <path d={starPath(42, 42.5, 10, 4.4)} fill="#fff7d6" />
      <circle cx={54} cy={12} r={2} fill="#fde047" />
      <circle cx={12} cy={54} r={2} fill="#a78bfa" />
    </>
  ),
  "sun-moon": (g: G) => (
    <>
      <path d="M32 6A26 26 0 0 0 32 58Z" fill="#7dd3fc" />
      <path d="M32 6A26 26 0 0 1 32 58Z" fill="#312e81" />
      <path d="M32 20V13M22 24L17 19M18 34H11M22 44L17 49M32 48V55" stroke="#f59e0b" strokeWidth={3} strokeLinecap="round" />
      <path d="M32 22A12 12 0 0 0 32 46Z" fill={g("sun")} />
      <path d="M32 22A12 12 0 0 1 32 46Z" fill="#e2e8f0" />
      <circle cx={37} cy={30} r={2} fill="#94a3b8" />
      <circle cx={36} cy={39} r={2.6} fill="#94a3b8" />
      <path d={starPath(50, 22, 3.4, 1.5)} fill="#fde68a" />
      <path d={starPath(50, 43, 2.8, 1.2)} fill="#fde68a" />
    </>
  ),
  door: (g: G) => (
    <>
      <rect x={14} y={6} width={36} height={50} rx={2} fill="#78350f" />
      <rect x={18} y={10} width={28} height={46} fill="#bae6fd" />
      <circle cx={38} cy={20} r={5} fill={g("sun")} />
      <path d="M18 42C26 34 36 34 46 40V56H18Z" fill={g("green")} />
      <path d="M31 56C30 48 38 46 36 38" stroke="#fde68a" strokeWidth={4} fill="none" />
      <path d="M18 10L30 15V61L18 56Z" fill={g("red")} />
      <circle cx={27} cy={37} r={1.8} fill="#fde047" />
      <rect x={8} y={55} width={48} height={3} rx={1.5} fill="#57534e" />
    </>
  ),
  shoe: (g: G) => (
    <>
      <path d="M7 22C12 26 17 25 21 19L25 17C30 27 38 33 49 35C56 36 60 40 60 46H6C4 38 4 30 7 22Z" fill={g("orange")} />
      <path d="M4 45H60C60 51 57 54 52 54H12C7 54 4 51 4 45Z" fill="#f8fafc" />
      <path d="M4 49H60C59 52.5 56 54 52 54H12C8 54 5 52 4 49Z" fill="#94a3b8" />
      <path d="M27 29L33 24M32 33L38 28M38 36L43 31" stroke={W} strokeWidth={3} strokeLinecap="round" />
      <path d="M8 40C17 42 26 40 31 34" stroke={W} strokeWidth={3.5} strokeLinecap="round" fill="none" />
      <path d="M9 27C8 31 8 34 8.5 37" {...hl} />
    </>
  ),
  bike: (g: G) => (
    <>
      {[16, 48].map((x) => (
        <g key={x}>
          <circle cx={x} cy={42} r={12} fill="none" stroke={INK} strokeWidth={4} />
          <circle cx={x} cy={42} r={12} fill="none" stroke="#94a3b8" strokeWidth={1.2} />
          <path d={`M${x} 32V52M${x - 10} 42H${x + 10}`} stroke="#cbd5e1" strokeWidth={1} />
          <circle cx={x} cy={42} r={2.5} fill="#64748b" />
        </g>
      ))}
      <path d="M16 42L25 23H42L30 42ZM25 23L30 42M48 42L41 17" stroke={g("red")} strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
      <path d="M41 17L49 14" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <path d="M19 19H29" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <path d="M25 23L24 19" stroke="#64748b" strokeWidth={3} />
      <circle cx={30} cy={42} r={4} fill={g("gold")} />
    </>
  ),
  goggles: (g: G) => (
    <>
      <path d="M8 28C2 24 2 14 12 12M56 28C62 24 62 14 52 12" stroke="#1d4ed8" strokeWidth={4} strokeLinecap="round" fill="none" />
      <path d="M27 29C30 25 34 25 37 29" stroke="#1d4ed8" strokeWidth={4} fill="none" />
      <rect x={5} y={20} width={24} height={19} rx={9.5} fill={g("blue")} />
      <rect x={35} y={20} width={24} height={19} rx={9.5} fill={g("blue")} />
      <rect x={9} y={24} width={16} height={11} rx={5.5} fill="#a5f3fc" />
      <rect x={39} y={24} width={16} height={11} rx={5.5} fill="#a5f3fc" />
      <path d="M12 30L17 26M42 30L47 26" stroke={W} strokeWidth={2.5} strokeLinecap="round" />
      <path d="M4 50C10 44 16 44 22 50C28 56 34 56 40 50C46 44 54 44 60 50" stroke="#38bdf8" strokeWidth={4.5} strokeLinecap="round" fill="none" />
    </>
  ),
  bib: (g: G) => (
    <>
      <path d="M20 4L26 18M44 4L38 18" stroke="#ef4444" strokeWidth={4} strokeLinecap="round" />
      <rect x={7} y={14} width={50} height={38} rx={4} fill={W} />
      <path d="M11 14H53A4 4 0 0 1 57 18V25H7V18A4 4 0 0 1 11 14Z" fill={g("red")} />
      {[[12, 19], [52, 19], [12, 47], [52, 47]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={1.8} fill="#94a3b8" />)}
      <circle cx={34} cy={29.5} r={3.2} fill={INK} />
      <path d="M32 35L28 41L20 43M32 35L38 39L43 36M32 35L25 33L21 37M28 41L35 43L33 49" stroke={INK} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
  helmet: (g: G) => (
    <>
      <path d="M5 38C5 20 18 10 34 10C50 10 60 22 60 38C60 41 57 42 54 41L38 38L10 43C7 43 5 41 5 38Z" fill={g("teal")} />
      <path d="M14 33C16 24 21 19 28 17M28 33C30 26 34 21 40 18M42 34C44 29 47 26 51 24" stroke="#134e4a" strokeWidth={5} strokeLinecap="round" fill="none" />
      <path d="M18 42L27 55L42 39" stroke={INK} strokeWidth={3} strokeLinejoin="round" fill="none" />
      <rect x={23} y={52} width={9} height={6} rx={2} fill="#fbbf24" />
      <path d="M10 31C12 23 16 18 21 15" {...hl} />
    </>
  ),
  signpost: (g: G) => (
    <>
      <path d="M2 56C12 44 24 46 32 50C42 44 54 46 62 56Z" fill={g("green")} />
      <rect x={29} y={6} width={6} height={48} rx={2} fill={g("wood")} />
      <path d="M12 11H46L55 18L46 25H12Z" fill={g("yellow")} />
      <path d="M52 28H20L11 35L20 42H52Z" fill={g("orange")} />
      <path d="M18 18H40M26 35H46" stroke={W} strokeOpacity={0.85} strokeWidth={3} strokeLinecap="round" />
    </>
  ),
  buoy: (g: G) => (
    <>
      <path d="M32 4V14" stroke="#64748b" strokeWidth={3} />
      <path d="M32 4L45 8L32 13Z" fill={g("yellow")} />
      <path d="M22 14H42L49 44H15Z" fill={g("red")} />
      <path d="M20 23H44L46.5 34H17.500Z" fill={W} />
      <path d="M2 44C8 38 14 38 20 44C26 50 32 50 38 44C44 38 54 38 62 44V52C56 60 8 60 2 52Z" fill={g("blue")} />
      <path d="M8 52C14 48 18 48 24 52M38 53C44 49 50 49 56 52" {...hl} />
    </>
  ),
  triathlon: (g: G) => (
    <>
      <circle cx={32} cy={19} r={15} fill={g("blue")} />
      <path d="M21 17C25 13 28 13 32 17C36 21 39 21 43 17M21 25C25 21 28 21 32 25C36 29 39 29 43 25" stroke={W} strokeWidth={3} strokeLinecap="round" fill="none" />
      <circle cx={17} cy={44} r={15} fill={g("green")} />
      <circle cx={17} cy={44} r={8.5} fill="none" stroke={W} strokeWidth={3} />
      <path d="M17 36V52M9 44H25" stroke={W} strokeWidth={1.5} />
      <circle cx={47} cy={44} r={15} fill={g("orange")} />
      <circle cx={49.5} cy={35.5} r={3} fill={W} />
      <path d="M47.5 40L44 46L38 47M47.5 40L52 43.500L56 42M47.5 40L42 39L39 42M44 46L50 48.500L48 54" stroke={W} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
  lotus: (g: G) => (
    <>
      <path d="M3 32C14 30 24 36 32 52C18 54 6 46 3 32Z" fill="#db2777" />
      <path d="M61 32C50 30 40 36 32 52C46 54 58 46 61 32Z" fill="#db2777" />
      <path d="M12 18C24 22 32 34 32 52C18 48 10 34 12 18Z" fill="#f472b6" />
      <path d="M52 18C40 22 32 34 32 52C46 48 54 34 52 18Z" fill="#f472b6" />
      <path d="M32 8C43 20 43 40 32 52C21 40 21 20 32 8Z" fill="#fbcfe8" />
      <path d="M32 40V50" stroke={g("gold")} strokeWidth={4} strokeLinecap="round" />
      <path d="M10 57H54" stroke="#22c55e" strokeWidth={5} strokeLinecap="round" />
      <path d="M27 20C25.5 26 25.5 31 27 36" {...hl} strokeOpacity={0.8} />
    </>
  ),
  rings: (g: G) => (
    <>
      <path d="M18 3V30M46 3V30" stroke={g("blue")} strokeWidth={5} />
      <rect x={13} y={14} width={10} height={6} rx={1.5} fill="#94a3b8" />
      <rect x={41} y={14} width={10} height={6} rx={1.5} fill="#94a3b8" />
      <circle cx={18} cy={42} r={12.5} fill="none" stroke="#92400e" strokeWidth={6.5} />
      <circle cx={18} cy={42} r={12.5} fill="none" stroke="#fbbf77" strokeWidth={4} />
      <circle cx={46} cy={42} r={12.5} fill="none" stroke="#92400e" strokeWidth={6.5} />
      <circle cx={46} cy={42} r={12.5} fill="none" stroke="#fbbf77" strokeWidth={4} />
    </>
  ),
  figure: (g: G) => (
    <>
      <circle cx={32} cy={10} r={7} fill="#cbd5e1" />
      <path d="M20 24L10 40M44 24L54 40" stroke={g("orange")} strokeWidth={7} strokeLinecap="round" />
      <path d="M27 42L24 59M37 42L40 59" stroke={g("green")} strokeWidth={8.5} strokeLinecap="round" />
      <path d="M22 19H42L41 31H23Z" fill={g("red")} />
      <path d="M23 31H41L39.5 43H24.500Z" fill={g("yellow")} />
      <circle cx={20} cy={22.5} r={5} fill={g("purple")} />
      <circle cx={44} cy={22.5} r={5} fill={g("purple")} />
      <path d="M32 20V42M26 35H38M26 39H38" stroke={W} strokeOpacity={0.55} strokeWidth={1.5} />
    </>
  ),
  "jump-rope": (g: G) => (
    <>
      <path d="M17 26C2 44 14 60 32 47C50 34 56 46 48 54C40 62 26 58 30 46C33 37 46 36 47 26" stroke="#0284c7" strokeWidth={5} fill="none" strokeLinecap="round" />
      <path d="M17 26C2 44 14 60 32 47C50 34 56 46 48 54C40 62 26 58 30 46C33 37 46 36 47 26" stroke="#38bdf8" strokeWidth={2.6} fill="none" strokeLinecap="round" />
      <g transform="rotate(14 20 16)">
        <rect x={14} y={3} width={10} height={25} rx={4} fill={g("red")} />
        <path d="M14 11H24M14 17H24" stroke="#7f1d1d" strokeWidth={2} />
      </g>
      <g transform="rotate(-14 44 16)">
        <rect x={40} y={3} width={10} height={25} rx={4} fill={g("red")} />
        <path d="M40 11H50M40 17H50" stroke="#7f1d1d" strokeWidth={2} />
      </g>
    </>
  ),
  bulb: (g: G) => (
    <>
      <path d="M32 2V6M9 11L12 14M55 11L52 14M3 31H8M61 31H56" stroke="#f59e0b" strokeWidth={3} strokeLinecap="round" />
      <path d="M32 10C44 10 51 18 51 28C51 37 43 40 42 47H22C21 40 13 37 13 28C13 18 20 10 32 10Z" fill={g("yellow")} />
      <path d="M23 31H41M23 26V36M41 26V36M19.5 28V34M44.5 28V34" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <rect x={23} y={47} width={18} height={5} rx={2} fill="#94a3b8" />
      <rect x={25} y={53} width={14} height={5} rx={2.5} fill="#64748b" />
      <path d="M19 24C20 19 23 16 28 15" {...hl} strokeOpacity={0.8} />
    </>
  ),
  whistle: (g: G) => (
    <>
      <path d="M46 20C54 10 60 14 58 4" stroke="#1d4ed8" strokeWidth={3.5} strokeLinecap="round" fill="none" />
      <path d="M22 20H58V33H40A18 18 0 1 1 22 20Z" fill={g("orange")} />
      <path d="M38 20H46V27H38Z" fill={INK} />
      <circle cx={23} cy={38} r={9} fill="#7c2d12" />
      <circle cx={25} cy={40} r={5} fill={g("gold")} />
      <path d="M8 32C10 27 14 24 19 23.5" {...hl} strokeOpacity={0.7} />
      <path d="M6 16L10 19M15 8L17 13M27 6V11" stroke="#f59e0b" strokeWidth={3} strokeLinecap="round" />
    </>
  ),
  clipboard: (g: G) => (
    <>
      <rect x={10} y={8} width={44} height={51} rx={5} fill={g("wood")} />
      <rect x={15} y={14} width={34} height={40} rx={2} fill={W} />
      <rect x={22} y={4} width={20} height={11} rx={3} fill="#94a3b8" />
      <text x={32} y={35} textAnchor="middle" fontFamily="system-ui,-apple-system,sans-serif" fontWeight={800} fontSize={18} fill="#dc2626">
        Rx
      </text>
      <path d="M20 42H44M20 48H36" stroke="#cbd5e1" strokeWidth={3} strokeLinecap="round" />
    </>
  ),
  friends: (g: G) => (
    <>
      <circle cx={21} cy={18} r={9} fill="#fcd9b6" />
      <path d="M12 17C12 6 30 6 30 17C25 17 22 14 20 12C18 15 15 17 12 17Z" fill="#7c4a2b" />
      <path d="M4 56C4 38 11 30 21 30C31 30 38 38 38 56Z" fill={g("blue")} />
      <circle cx={44} cy={21} r={9} fill="#a8754f" />
      <path d="M35 20C35 9 53 9 53 20C49 18 46 16 44 16C42 16 39 18 35 20Z" fill={INK} />
      <path d="M28 56C28 40 34 33 44 33C54 33 60 40 60 56Z" fill={g("orange")} />
      <path d="M9 50C9 42 12 37 17 35M35 48C36 43 38 40 41 38.5" {...hl} />
    </>
  ),
  house: (g: G) => (
    <>
      <rect x={43} y={9} width={7} height={14} fill="#78350f" />
      <rect x={11} y={27} width={42} height={31} fill="#fef3c7" />
      <path d="M32 5L60 30H4Z" fill={g("red")} />
      {[[16, 32], [38, 32], [16, 45], [38, 45]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <rect x={x} y={y} width={10} height={10} rx={1.5} fill={g("yellow")} />
          <circle cx={x! + 5} cy={y! + 4} r={2.2} fill={INK} />
          <path d={`M${x! + 1.5} ${y! + 10}C${x! + 1.5} ${y! + 6} ${x! + 8.5} ${y! + 6} ${x! + 8.5} ${y! + 10}Z`} fill={INK} />
        </g>
      ))}
      <rect x={28} y={43} width={8} height={15} rx={1} fill={g("blue")} />
    </>
  ),
  target: (g: G) => (
    <>
      <path d="M18 50L12 60M42 50L48 60" stroke="#78350f" strokeWidth={4} strokeLinecap="round" />
      <circle cx={30} cy={34} r={24} fill={g("red")} />
      <circle cx={30} cy={34} r={17.5} fill={W} />
      <circle cx={30} cy={34} r={11.5} fill={g("red")} />
      <circle cx={30} cy={34} r={5} fill={W} />
      <path d="M30 34L52 12" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <path d="M48 16V7L56 2V9H62L57 16Z" fill={g("gold")} />
    </>
  ),
  piano: () => (
    <>
      <path d="M8 30L40 10L44 14L12 32Z" fill="#111827" stroke="#6b7280" strokeWidth={1.2} strokeLinejoin="round" />
      <path d="M30 30L36 16" stroke="#6b7280" strokeWidth={1.5} />
      <path d="M6 32H44C50 32 54 28 58 22C60 30 58 40 50 42H6Z" fill="#1f2937" stroke="#6b7280" strokeWidth={1.2} strokeLinejoin="round" />
      <rect x={6} y={32} width={20} height={5} fill={W} />
      <path d="M9 32V35M12 32V35M17 32V35M20 32V35M23 32V35" stroke="#111827" strokeWidth={1.6} />
      <rect x={9} y={42} width={3} height={14} rx={1} fill="#111827" />
      <rect x={44} y={42} width={3} height={14} rx={1} fill="#111827" />
      <path d="M30 39H48" stroke={W} strokeOpacity={0.2} strokeWidth={2} strokeLinecap="round" />
    </>
  ),
  bison: (g: G) => (
    <>
      <rect x={40} y={42} width={5} height={13} rx={2} fill="#5c3a22" />
      <rect x={48} y={42} width={5} height={13} rx={2} fill="#5c3a22" />
      <path d="M54 30C58 33 58 37 57 40" stroke="#4a2c17" strokeWidth={2.5} strokeLinecap="round" fill="none" />
      <path d="M10 40C8 26 18 16 30 18C38 12 52 18 54 30C58 36 56 44 50 46H16C12 46 10 44 10 40Z" fill={g("bison")} />
      <path d="M10 40C8 26 18 16 30 18C35 24 33 38 27 46H16C12 46 10 44 10 40Z" fill="#3b2414" />
      <rect x={16} y={42} width={5.5} height={14} rx={2} fill="#3b2414" />
      <rect x={26} y={42} width={5.5} height={14} rx={2} fill="#3b2414" />
      <path d="M4 36C4 28 10 26 16 28C20 32 20 42 14 46C8 46 4 42 4 36Z" fill="#2d1b0f" />
      <path d="M8 29C5 25 7 20 11 20M17 28C19 24 18 20 15 19" stroke="#f5f5f4" strokeWidth={2.5} strokeLinecap="round" fill="none" />
      <circle cx={9} cy={34} r={1.5} fill={W} />
      <path d="M24 22C30 18 38 17 44 20" {...hl} strokeOpacity={0.25} />
    </>
  ),
  hippo: (g: G) => (
    <>
      <rect x={24} y={44} width={8} height={12} rx={3} fill="#6b6b8f" />
      <rect x={42} y={44} width={8} height={12} rx={3} fill="#6b6b8f" />
      <ellipse cx={37} cy={35} rx={21} ry={15} fill={g("hippo")} />
      <circle cx={17} cy={20} r={3.2} fill="#6b6b8f" />
      <circle cx={25} cy={20} r={3.2} fill="#6b6b8f" />
      <path d="M6 34C6 24 14 20 22 22C28 24 30 30 28 38C27 44 20 48 13 46C8 45 6 40 6 34Z" fill="#8a8aad" />
      <ellipse cx={12} cy={39} rx={8} ry={6.5} fill="#a3a3c4" />
      <circle cx={9} cy={37} r={1.3} fill="#3f3f5a" />
      <circle cx={14.5} cy={36} r={1.3} fill="#3f3f5a" />
      <ellipse cx={23} cy={40} rx={3} ry={2} fill="#f9a8d4" fillOpacity={0.6} />
      <circle cx={18} cy={28} r={2.1} fill={INK} />
      <path d="M30 24C36 21 44 21 50 24" {...hl} strokeOpacity={0.3} />
    </>
  ),
  "camper-van": (g: G) => (
    <>
      <path d="M14 14L18 8H40L44 14Z" fill="#f97316" />
      <path d="M6 44V24C6 18 10 14 16 14H46C52 14 56 20 58 28V44C58 46 57 47 55 47H9C7 47 6 46 6 44Z" fill={W} />
      <path d="M6 32H58V44C58 46 57 47 55 47H9C7 47 6 46 6 44Z" fill={g("teal")} />
      <rect x={10} y={18} width={10} height={9} rx={2} fill={GLASS} />
      <rect x={23} y={18} width={10} height={9} rx={2} fill={GLASS} />
      <rect x={36} y={18} width={8} height={9} rx={2} fill={GLASS} />
      <path d="M47 18H50C53 19 55 23 56 27H47Z" fill={GLASS} />
      <circle cx={53} cy={38} r={2} fill={W} />
      {wheel(16, 47)}
      {wheel(48, 47)}
    </>
  ),
  "t-rex": (g: G) => (
    <>
      <path d="M14 14C14 9 18 6 24 6H34C38 6 40 9 40 12V18C40 20 38 21 36 21H30V24C38 24 46 30 50 40L60 50C54 52 48 50 44 46L42 56H35L35 48C32 50 30 50 28 50L28 56H21L21 46C17 42 15 36 17 28L14 22Z" fill={g("green")} />
      <path d="M20 34C21 42 26 47 33 48C27 44 23 40 20 34Z" fill="#bbf7d0" fillOpacity={0.8} />
      <path d="M29 31L34 33L33 37" stroke="#166534" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M30 21L31.5 23L33 21L34.5 23L36 21" stroke={W} strokeWidth={1.6} strokeLinejoin="round" fill="none" />
      <path d="M18 12C19 9 21 8 24 8" {...hl} strokeWidth={2.4} />
      <circle cx={28} cy={12} r={2.4} fill={W} />
      <circle cx={28.6} cy={12} r={1.3} fill="#0f172a" />
    </>
  ),
  bus: (g: G) => (
    <>
      <rect x={4} y={14} width={56} height={32} rx={5} fill={g("yellow")} />
      <rect x={8} y={19} width={9} height={11} rx={1.5} fill={GLASS} />
      <rect x={19} y={19} width={9} height={11} rx={1.5} fill={GLASS} />
      <rect x={30} y={19} width={9} height={11} rx={1.5} fill={GLASS} />
      <rect x={42} y={19} width={7} height={24} rx={1.5} fill={GLASS} />
      <rect x={52} y={19} width={5} height={15} rx={1.5} fill={GLASS} />
      <rect x={4} y={34} width={38} height={3} fill="#b45309" />
      <circle cx={57.5} cy={40} r={1.6} fill={W} />
      {wheel(15)}
      {wheel(50)}
    </>
  ),
  "fire-engine": (g: G) => (
    <>
      <rect x={6} y={20} width={36} height={5} rx={1} fill="#e5e7eb" />
      <path d="M11 20V25M17 20V25M23 20V25M29 20V25M35 20V25" stroke="#9ca3af" strokeWidth={1.5} />
      <rect x={46} y={18} width={6} height={4} rx={1} fill="#3b82f6" />
      <path d="M42 22H52C54 22 55 23 56 25L60 33V46H42Z" fill={g("red")} />
      <path d="M45 25H52L56 32H45Z" fill={GLASS} />
      <rect x={4} y={27} width={39} height={19} rx={2} fill={g("red")} />
      <rect x={8} y={30} width={10} height={8} rx={1} fill="#b91c1c" />
      <rect x={21} y={30} width={10} height={8} rx={1} fill="#b91c1c" />
      <rect x={4} y={40} width={56} height={2} fill={W} fillOpacity={0.8} />
      {wheel(14)}
      {wheel(32)}
      {wheel(51)}
    </>
  ),
} satisfies Record<string, (g: G) => ReactNode>;

export type BadgeArtKey = keyof typeof ART;

/** Art for unknown keys, e.g. a friend's summary published by an older app (emoji) or a newer one. */
export const FALLBACK_ART: BadgeArtKey = "star";

export const isBadgeArt = (k: unknown): k is BadgeArtKey => typeof k === "string" && Object.hasOwn(ART, k);

const grad = (id: string, stops: string[], diagonal = false) => (
  <linearGradient key={id} id={id} x1="0" y1="0" x2={diagonal ? "1" : "0"} y2="1">
    {stops.map((c, i) => (
      <stop key={i} offset={i / (stops.length - 1)} stopColor={c} />
    ))}
  </linearGradient>
);

const GRADIENTS: [string, string[], boolean?][] = [
  ["flame", ["#ffb02e", "#f0441d"]],
  ["gold", ["#ffe07a", "#f5b51c", "#c98408"], true],
  ["silver", ["#f4f6f8", "#c3cad3", "#8b96a3"], true],
  ["bronze", ["#f2b58a", "#c97a45", "#8f4f25"], true],
  ["blue", ["#5b9dff", "#1d4fd8"]],
  ["grey", ["#b4bdc9", "#7f8a99"]],
  ["green", ["#4ade80", "#15803d"]],
  ["red", ["#ff6b5e", "#d42a1f"]],
  ["orange", ["#fdba74", "#ea580c"]],
  ["yellow", ["#fde047", "#f59e0b"]],
  ["sand", ["#fcd34d", "#f59e0b"]],
  ["sun", ["#fde047", "#f97316"]],
  ["wood", ["#b45309", "#78350f"]],
  ["iron", ["#5b6472", "#1f2937"]],
  ["purple", ["#a78bfa", "#6d28d9"]],
  ["teal", ["#2dd4bf", "#0f766e"]],
  ["brown", ["#a8754f", "#6b4226"]],
  ["bison", ["#7c4a2b", "#4a2c17"]],
  ["hippo", ["#a5a5c6", "#6b6b8f"]],
];

function useScope(): [string, G] {
  const p = `b${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return [p, (n) => `url(#${p}${n})`];
}

const Defs = ({ p }: { p: string }) => (
  <defs>
    {GRADIENTS.map(([id, stops, diag]) => grad(p + id, stops, diag))}
    <radialGradient id={`${p}face`} cx="0.5" cy="0.35" r="0.7">
      <stop offset="0" style={{ stopColor: "var(--color-surface)" }} />
      <stop offset="1" style={{ stopColor: "var(--color-surface-2)" }} />
    </radialGradient>
    <filter id={`${p}grey`}>
      <feColorMatrix type="saturate" values="0" />
    </filter>
  </defs>
);

/** The illustration on its own (volume tiers, the friend streak flame). */
export function BadgeArt({ art, className }: { art: string; className?: string }) {
  const [p, g] = useScope();
  const key = isBadgeArt(art) ? art : FALLBACK_ART;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" data-art={key}>
      <Defs p={p} />
      {ART[key](g)}
    </svg>
  );
}

function Plate({ mark, fill }: { mark: string; fill: string }) {
  const w = 11 + mark.length * 6;
  return (
    <g transform="translate(32 55.5)">
      <rect x={-w / 2} y={-7.5} width={w} height={15} rx={7.5} fill={INK} stroke={fill} strokeWidth={2} />
      <text y={3.7} textAnchor="middle" fontFamily="system-ui,-apple-system,sans-serif" fontWeight={800} fontSize={10.5} fill={W}>{mark}</text>
    </g>
  );
}

/**
 * Achievement medallion: the metal ring shows the tier. Locked badges get a dashed muted ring,
 * greyed-out art and a lock, so they differ by shape as well as colour.
 */
export function BadgeMedal({ art, tier, mark, locked = false, className }: { art: string; tier: BadgeTier; /** The step of a series, on a plate at the bottom. */ mark?: string; locked?: boolean; className?: string }) {
  const [p, g] = useScope();
  const key = isBadgeArt(art) ? art : FALLBACK_ART;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" data-art={key} data-locked={locked || undefined}>
      <Defs p={p} />
      {locked ? (
        <circle cx={32} cy={32} r={30} fill="var(--color-surface-2)" stroke="var(--color-muted)" strokeWidth={2} strokeDasharray="4 3.2" />
      ) : (
        <>
          <circle cx={32} cy={32} r={31.5} fill={g(tier)} />
          <circle cx={32} cy={32} r={26.5} fill={g("face")} />
          <path d="M11 25A23 23 0 0 1 40 9.5" stroke={W} strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round" fill="none" />
        </>
      )}
      <g transform="translate(32 33) scale(0.66) translate(-32 -32)" filter={locked ? `url(#${p}grey)` : undefined} opacity={locked ? 0.35 : 1}>
        {ART[key](g)}
      </g>
      {mark && !locked && <Plate mark={mark} fill={g(tier)} />}
      {locked && (
        <g transform="translate(47 47)">
          <circle r={9.5} fill="var(--color-surface)" stroke="var(--color-border)" strokeWidth={1} />
          <rect x={-5} y={-2} width={10} height={8} rx={2} fill="var(--color-muted)" />
          <path d="M-3 -2V-4.5A3 3 0 0 1 3 -4.5V-2" stroke="var(--color-muted)" strokeWidth={2} fill="none" />
        </g>
      )}
    </svg>
  );
}
