const BUCHAREST_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function getZoneOffsetMs(utcMs) {
  const parts = BUCHAREST_FORMATTER.formatToParts(new Date(utcMs));
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const asUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour,
    map.minute,
    map.second
  );
  return asUtc - utcMs;
}

/**
 * Converts wall-clock date/time in Europe/Bucharest (EET/EEST) to an ISO-8601 UTC string.
 */
export function bucharestLocalToIsoUtc(year, month, day, hour = 0, minute = 0) {
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const firstOffset = getZoneOffsetMs(naiveUtc);
  let adjusted = naiveUtc - firstOffset;
  const secondOffset = getZoneOffsetMs(adjusted);
  if (secondOffset !== firstOffset) {
    adjusted = naiveUtc - secondOffset;
  }
  return new Date(adjusted).toISOString();
}
