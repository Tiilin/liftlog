/**
 * How sharp and how often an animation is drawn. A phone that can't keep up gets fewer dots, then every other picture.
 *
 * All we can see is the time between two pictures, and a long one doesn't have to be our doing: iOS shows web pages 30 times a second in
 * Low Power Mode, however little there is to draw. So before anything is lowered we stop drawing for a moment and see how fast the phone
 * is on its own.
 */
export interface Pace {
  /** The most dots to draw per point. */
  dots: () => number;
  /** Called for every picture the phone can show, with the milliseconds since the last one. "skip": time goes on but nothing is drawn. "wait": time stands still too. */
  next: (passed: number) => "draw" | "skip" | "wait";
}

const LEVELS = [{ dots: 3, every: 1 }, { dots: 2, every: 1 }, { dots: 2, every: 2 }] as const;
/** Milliseconds between pictures at 60 a second. Faster screens get no extra demands. */
const SMOOTH = 1000 / 60;
/** Longer than this is a break, such as another app in front, and says nothing about the speed. */
const BREAK = 250;
const FIRST_TRY = 8000, LAST_TRY = 120_000;

export function createPace(): Pace {
  let level = 0, count = 0;
  /** The shortest time between pictures the phone has shown it can do. */
  let beat = SMOOTH;
  let slow = 0, late = 0, quick = 0;
  /** Pictures left to wait while the phone shows its own speed, and the shortest time seen meanwhile. */
  let waits = 0, own = Infinity;
  /** How long it has gone well on a lower level, and how long it must before the better one is tried again. */
  let well = 0, patience = FIRST_TRY;

  const judge = () => {
    beat = Math.max(SMOOTH, own);
    // As slow without us as with us: drawing less would not help.
    if (late < beat * 1.5) return;
    if (level < LEVELS.length - 1) level++;
    else return;
    well = 0;
  };

  return {
    dots: () => LEVELS[level]!.dots,
    next(passed) {
      if (passed <= 0 || passed > BREAK) return "draw";
      if (waits) {
        own = Math.min(own, passed);
        if (--waits === 0) judge();
        return "wait";
      }
      // The phone has become faster, e.g. Low Power Mode was turned off.
      quick = passed < beat * 0.75 ? quick + 1 : 0;
      if (quick > 5) { beat = SMOOTH; quick = 0; }

      if (passed > beat * 1.5) { slow++; late = slow === 1 ? passed : late + (passed - late) * 0.2; well = 0; }
      else { slow = Math.max(0, slow - 0.5); well += passed; }
      if (slow > 12) {
        slow = 0;
        if (level < LEVELS.length - 1) { waits = 4; own = Infinity; return "wait"; }
      }
      if (level && well > patience) { level--; well = 0; patience = Math.min(LAST_TRY, patience * 2); }
      return count++ % LEVELS[level]!.every ? "skip" : "draw";
    },
  };
}
