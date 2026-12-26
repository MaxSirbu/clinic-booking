import assert from "node:assert/strict";
import { test } from "node:test";
import { freeStarts, type Period } from "../src/scheduling/slots.ts";

const MINUTE = 60_000;
/** "10:30" as milliseconds, so the examples read like a diary. */
const at = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return (hours * 60 + minutes) * MINUTE;
};
const period = (from: string, to: string): Period => ({ start: at(from), end: at(to) });
const asTime = (ms: number) => new Date(ms).toISOString().slice(11, 16);

function starts(options: {
  shifts: Period[];
  busy?: Period[];
  minutes: number;
  pause?: number;
  rooms?: Period[][];
  from?: string;
}) {
  return freeStarts({
    shifts: options.shifts,
    busy: options.busy ?? [],
    duration: options.minutes * MINUTE,
    pause: (options.pause ?? 0) * MINUTE,
    rooms: options.rooms ?? null,
    step: 30 * MINUTE,
    bookable: { start: at(options.from ?? "00:00"), end: at("24:00") },
  }).map(asTime);
}

test("offers only times that end before the shift does", () => {
  assert.deepEqual(starts({ shifts: [period("09:00", "11:00")], minutes: 60 }), [
    "09:00",
    "09:30",
    "10:00",
  ]);
});

test("skips every start that would touch a busy period", () => {
  assert.deepEqual(
    starts({
      shifts: [period("09:00", "13:00")],
      busy: [period("10:00", "11:00")],
      minutes: 60,
    }),
    ["09:00", "11:00", "11:30", "12:00"],
  );
});

test("never runs over the lunch break", () => {
  assert.deepEqual(
    starts({ shifts: [period("13:00", "14:00"), period("11:00", "12:00")], minutes: 50 }),
    ["11:00", "13:00"],
  );
});

test("keeps the break after an appointment free, but lets the last one run past the shift", () => {
  assert.deepEqual(
    starts({
      shifts: [period("09:00", "12:00")],
      busy: [period("10:30", "11:00")],
      minutes: 60,
      pause: 15,
    }),
    ["09:00", "11:00"],
  );
});

test("needs one of the rooms to be free the whole time", () => {
  const shifts = [period("09:00", "11:00")];
  const taken = [period("09:00", "09:30")];
  const later = [period("10:00", "11:00")];
  assert.deepEqual(starts({ shifts, minutes: 60, rooms: [taken] }), ["09:30", "10:00"]);
  assert.deepEqual(starts({ shifts, minutes: 60, rooms: [taken, later] }), [
    "09:00",
    "09:30",
    "10:00",
  ]);
  assert.deepEqual(starts({ shifts, minutes: 60, rooms: [] }), []);
});

test("hides times that are too close to now", () => {
  assert.deepEqual(starts({ shifts: [period("09:00", "11:00")], minutes: 30, from: "09:45" }), [
    "10:00",
    "10:30",
  ]);
});
