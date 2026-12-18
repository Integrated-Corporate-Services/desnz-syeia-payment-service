const DATE_PARTS_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_PARTS_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?Z$/;

function isValidDayOfMonth(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

export function isValidCalendarDate(value: string): boolean {
  const parts = DATE_PARTS_REGEX.exec(value);
  if (!parts) return false;
  return isValidDayOfMonth(Number(parts[1]), Number(parts[2]), Number(parts[3]));
}

export function isValidUtcDateTime(value: string): boolean {
  const parts = DATE_TIME_PARTS_REGEX.exec(value);
  if (!parts) return false;
  const [hour, minute, second] = [Number(parts[4]), Number(parts[5]), Number(parts[6])];
  if (hour > 23 || minute > 59 || second > 59) return false;
  return isValidDayOfMonth(Number(parts[1]), Number(parts[2]), Number(parts[3]));
}
