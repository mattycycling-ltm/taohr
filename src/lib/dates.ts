/** Today's date in Manila as YYYY-MM-DD. TaoHR's users and rules live in Asia/Manila. */
export function todayInManila(now: Date = new Date()): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The same calendar date `years` earlier. 29 February becomes 28 February when needed. */
export function yearsBefore(date: string, years: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const year = y - years;
  const lastDayOfMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const day = Math.min(d, lastDayOfMonth);
  return `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
