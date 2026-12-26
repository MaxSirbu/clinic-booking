type Cell = string | number | null;

const isPhone = /^\+?[0-9 ()-]+$/;

/**
 * One cell of a CSV file. A text such as "=HYPERLINK(...)" would run as a formula when the
 * file is opened in Excel, so it gets an apostrophe in front.
 */
function writeCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) && !isPhone.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** A CSV file with a mark at the start, so Excel reads the Romanian letters correctly. */
export const writeCsv = (rows: Cell[][]) =>
  `\uFEFF${rows.map((row) => `${row.map(writeCell).join(",")}\r\n`).join("")}`;
