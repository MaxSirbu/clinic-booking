const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Start times are offered every 30 minutes, counted from the start of a shift. */
export const SLOT_STEP = 30 * MINUTE;
/** Nobody can book a time that starts in less than an hour. */
export const MIN_NOTICE = 60 * MINUTE;
/** Bookings open 60 days ahead. */
export const BOOKING_WINDOW = 60 * DAY;
/** How long a time is held while the patient pays the deposit. */
export const PAYMENT_TIME = 35 * MINUTE;
/** Upcoming online appointments for one email. Without accounts, this keeps the agenda free. */
export const MAX_UPCOMING = 10;
/** A patient who cancels at least this early gets the deposit back. */
export const FREE_CANCELLATION = 24 * HOUR;
