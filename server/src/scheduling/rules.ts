const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Start times are offered every 30 minutes, counted from the start of a shift. */
export const SLOT_STEP = 30 * MINUTE;
/** Nobody can book a time that starts in less than an hour. */
export const MIN_NOTICE = 60 * MINUTE;
/** Bookings open 60 days ahead. */
export const BOOKING_WINDOW = 60 * DAY;
