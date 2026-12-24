/** A period in milliseconds since 1970. The end is not part of it. */
export type Period = { start: number; end: number };

/**
 * Free start times: the shifts, minus everything that already takes the specialist's time.
 * No database and no clock in here, which keeps the rule easy to read and test.
 */
export function freeStarts(input: {
  shifts: Period[];
  busy: Period[];
  duration: number;
  step: number;
  /** Only starts inside this period are offered. */
  bookable: Period;
}): number[] {
  const { shifts, busy, duration, step, bookable } = input;
  const starts: number[] = [];

  for (const shift of shifts) {
    // The appointment has to end before the shift does.
    for (let start = shift.start; start + duration <= shift.end; start += step) {
      const allowed = start >= bookable.start && start < bookable.end;
      const taken = busy.some((b) => start < b.end && b.start < start + duration);
      if (allowed && !taken) starts.push(start);
    }
  }
  return starts.sort((a, b) => a - b);
}
