const base = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const DumbbellIcon = () => (
  <svg {...base} aria-hidden="true"><path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12" /></svg>
);
export const ListIcon = () => (
  <svg {...base} aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
);
export const UserIcon = () => (
  <svg {...base} aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
);
export const SearchIcon = ({ size = 18 }: { size?: number }) => (
  <svg {...base} width={size} height={size} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const ChevronLeft = () => (
  <svg {...base} aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
);
export const ClockIcon = () => (
  <svg {...base} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const PencilIcon = () => (
  <svg {...base} width={20} height={20} aria-hidden="true"><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>
);
export const GearIcon = () => (
  <svg {...base} width={20} height={20} aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
);
export const ChartIcon = () => (
  <svg {...base} aria-hidden="true"><path d="M3 3v18h18" /><path d="m7 15 4-4 3 3 5-6" /></svg>
);
export const CalendarIcon = () => (
  <svg {...base} aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" /></svg>
);
/** Bathroom scale (body weight). */
export const ScaleIcon = () => (
  <svg {...base} aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M7.5 10a5 5 0 0 1 9 0" /><path d="m12 11 1.5-3.5" /></svg>
);
export const BarsIcon = () => (
  <svg {...base} width={48} height={48} strokeWidth={1.5} aria-hidden="true"><rect x="4" y="13" width="4" height="7" rx="1" /><rect x="10" y="9" width="4" height="11" rx="1" /><rect x="16" y="4" width="4" height="16" rx="1" /></svg>
);
export const InfoIcon = () => (
  <svg {...base} width={18} height={18} strokeWidth={2.5} aria-hidden="true"><path d="M12 11v6M12 7.5h.01" /></svg>
);
export const CheckIcon = () => (
  <svg {...base} width={14} height={14} strokeWidth={3.5} aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const ClipboardIcon = () => (
  <svg {...base} aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01" /></svg>
);
export const UsersIcon = () => (
  <svg {...base} aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5" /></svg>
);
export const ChevronRight = () => (
  <svg {...base} width={16} height={16} aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
);
export const TimerIcon = () => (
  <svg {...base} width={16} height={16} aria-hidden="true"><circle cx="12" cy="13.5" r="7.5" /><path d="M12 13.5V10M10 2.5h4M18.5 6.5 17 8" /></svg>
);
export const NoteIcon = () => (
  <svg {...base} width={16} height={16} aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M14 3l5 5M14 3v5h5M19 8v4M17 18h6M20 15v6" /></svg>
);
export const ShareIcon = () => (
  <svg {...base} width={22} height={22} aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>
);

export const MoreIcon = () => (
  <svg {...base} strokeWidth={3} aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
);

// From Lucide (ISC licence, https://lucide.dev), copied in as inline SVG. Sized per use.
type Sized = { size?: number; strokeWidth?: number };
/** A goal (Lucide "target"). */
export const TargetIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></svg>
);
export const TrophyIcon = ({ size = 16, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3M4 22h16M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1zM6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3" /></svg>
);
export const MoonIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /></svg>
);
export const HandIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" /></svg>
);
export const MegaphoneIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6" /></svg>
);
export const SendIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.02.94l7.93 3.18a2 2 0 0 1 1.11 1.11zM21.85 2.15l-10.94 10.94" /></svg>
);
export const HandshakeIcon = ({ size = 48, strokeWidth = 1.5 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m11 17 2 2a1 1 0 1 0 3-3M14 14l2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4M21 3l1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8" /></svg>
);
export const CircleCheckIcon = ({ size = 48, strokeWidth = 1.5 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" /></svg>
);
export const LinkIcon = ({ size = 14, strokeWidth = 2.5 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13M13 18l-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11M9 15l6-6" /></svg>
);
export const BellIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></svg>
);
export const DatabaseIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0" /></svg>
);
export const TrashIcon = ({ size = 20, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" /></svg>
);
export const UnlinkIcon = ({ size = 20, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71M5.17 11.75l-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71M8 2v3M2 8h3M16 22v-3M22 16h-3" /></svg>
);
export const ChevronDown = ({ size = 16, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
);
export const GripIcon = ({ size = 22, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M4 9h16M4 15h16" /></svg>
);
export const BikeIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="18.5" cy="17.5" r="3.5" /><circle cx="5.5" cy="17.5" r="3.5" /><circle cx="15" cy="5" r="1" /><path d="M12 17.5V14l-3-3 4-3 2 3h2" /></svg>
);
export const MountainIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m8 3 4 8 5-5 5 15H2L8 3z" /></svg>
);
export const TreeIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17ZM12 22v-3" /></svg>
);
export const WatchIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="12" cy="12" r="6" /><path d="M12 10v2.2l1.6 1M16.13 7.66l-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05M7.88 16.36l.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05" /></svg>
);
// From Tabler (MIT licence, https://tabler.io/icons).
export const RunIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="13" cy="4" r="1" /><path d="m4 17 5 1 .75-1.5M15 21v-4l-4-3 1-6M7 12V9l5-1 3 3 3 1" /></svg>
);
export const WalkIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="13" cy="4" r="1" /><path d="m7 21 3-4M16 21l-2-4-3-3 1-6M6 12l2-3 4-1 3 3 3 1" /></svg>
);
/** Tabler "swimming". */
export const SwimIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="16" cy="8" r="2" /><path d="m6 11 4-2 3.5 3-1.5 2M3 16.75a2.4 2.4 0 0 0 1 .25 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 1-.25" /></svg>
);
/** Tabler "ripple". */
export const WavesIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M3 7c3-2 6-2 9 0s6 2 9 0M3 17c3-2 6-2 9 0s6 2 9 0M3 12c3-2 6-2 9 0s6 2 9 0" /></svg>
);
export const ReorderIcon = ({ size = 20, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16" /></svg>
);
export const SparklesIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0zM20 3v4M22 5h-4" /></svg>
);
/** A workout of the day (Lucide "flame"). */
export const FlameIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>
);
/** Rounds of the same exercises (Lucide "repeat"). */
export const RepeatIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></svg>
);
/** A workout made of several parts (Lucide "layers"). */
export const LayersIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m12 2 10 5-10 5L2 7l10-5Z" /><path d="m2 12 10 5 10-5M2 17l10 5 10-5" /></svg>
);
export const PlusIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
);
export const SwipeRightIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const SwapIcon = ({ size = 20, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4" /></svg>
);
export const HeartPulseIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7ZM3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27" /></svg>
);
export const HouseIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M15 21v-8H9v8M3 10l9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
);
export const BuildingIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01" /></svg>
);
/** Cross-country skiing (Lucide "snowflake"). */
export const SnowflakeIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="m10 20-1.25-2.5L6 18M10 4 8.75 6.5 6 6M14 20l1.25-2.5L18 18M14 4l1.25 2.5L18 6M17 21l-3-6h-4M17 3l-3 6 1.5 3M2 12h6.5L10 9M20 10l-1.5 2 1.5 2M22 12h-6.5L14 15M4 10l1.5 2L4 14M7 21l3-6-1.5-3M7 3l3 6h4" /></svg>
);
/** A roller ski from the side. */
export const RollerSkiIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M2 13h18l2-2M9 13v-3l1-5h3l.5 4 3 1v3" /><circle cx="5.5" cy="17" r="2" /><circle cx="17.5" cy="17" r="2" /></svg>
);
/** A double poling machine: a flywheel on a post, with a cord and handle on each side. */
export const SkiErgIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="12" cy="6" r="3.5" /><path d="M12 9.5V21M8 21h8M6 6v7M18 6v7M4.5 13h3M16.5 13h3" /></svg>
);
/** Lucide "leaf". */
export const LeafIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" /></svg>
);
/** Tabler "yoga". */
export const YogaIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><circle cx="12" cy="4" r="1" /><path d="M4 20h4l1.5-3M17 20l-1-5h-5l1-7M4 10l4-1 4-1 4 1.5 4 1.5" /></svg>
);
/** Someone hanging from a bar (calisthenics). */
export const PullUpIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M3 3h18M7 3v5l5 3 5-3V3M12 11v5l-2.5 5M12 16l2.5 5" /><circle cx="12" cy="6.5" r="1.2" /></svg>
);
/* Lucide scan-face, square-plus and fingerprint */
export const FaceIdIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" /></svg>
);
export const SquarePlusIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M8 12h8M12 8v8" /></svg>
);
export const FingerprintIcon = ({ size = 24, strokeWidth = 2 }: Sized) => (
  <svg {...base} width={size} height={size} strokeWidth={strokeWidth} aria-hidden="true"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M14 13.12c0 2.38 0 6.38-1 8.88M17.29 21.02c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2M8.65 22c.21-.66.45-1.32.57-2M9 6.8a6 6 0 0 1 9 5.2v2" /></svg>
);
