/** A period in milliseconds since 1970. The end is not part of it. */
export type Period = { start: number; end: number };

const isFree = (busy: Period[], start: number, end: number) =>
  !busy.some((b) => start < b.end && b.start < end);

/**
 * Free start times: the shifts, minus everything that already takes the specialist's time.
 * No database and no clock in here, which keeps the rule easy to read and test.
 */
export function freeStarts(input: {
  shifts: Period[];
  busy: Period[];
  duration: number;
  /** Kept free after the appointment. It may go past the end of the shift. */
  pause: number;
  /** For every room that would do, when it is taken. Null when no room is needed. */
  rooms: Period[][] | null;
  step: number;
  /** Only starts inside this period are offered. */
  bookable: Period;
}): number[] {
  const { shifts, busy, duration, pause, rooms, step, bookable } = input;
  const starts: number[] = [];

  for (const shift of shifts) {
    // The appointment has to end before the shift does.
    for (let start = shift.start; start + duration <= shift.end; start += step) {
      const end = start + duration + pause;
      const allowed = start >= bookable.start && start < bookable.end;
      const roomFree = rooms === null || rooms.some((taken) => isFree(taken, start, end));
      if (allowed && roomFree && isFree(busy, start, end)) starts.push(start);
    }
  }
  return starts.sort((a, b) => a - b);
}
