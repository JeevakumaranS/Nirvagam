const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function dateOnlyToUtcDate(value: string): Date | null {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatDateOnly(
  value: string,
  locale?: string,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
  },
): string {
  const date = dateOnlyToUtcDate(value);
  return date
    ? new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
        date,
      )
    : "";
}

export function formatDateOnlyRange(
  from: string,
  to: string,
  locale?: string,
): string {
  const formattedFrom = formatDateOnly(from, locale);
  const formattedTo = formatDateOnly(to, locale);
  if (!formattedFrom) return formattedTo;
  if (!formattedTo || from === to) return formattedFrom;
  return `${formattedFrom} – ${formattedTo}`;
}
