function offsetOf(timeZone: string, now: Date) {
  const name =
    new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(now)
      .find(({ type }) => type === 'timeZoneName')?.value ?? 'GMT';
  const [, sign = '+', hours = '0', minutes = '0'] = /GMT([+-])?(\d+)?(?::(\d+))?/.exec(name) ?? [];
  return { name, minutes: (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) };
}

function cityOf(timeZone: string) {
  return (timeZone.split('/').at(-1) ?? timeZone).replaceAll('_', ' ');
}

export function timeZoneLabel(timeZone: string, now = new Date()) {
  return `${cityOf(timeZone)} (${offsetOf(timeZone, now).name})`;
}

export function timeZoneOptions(now = new Date()) {
  return Intl.supportedValuesOf('timeZone')
    .map((timeZone) => ({ timeZone, offset: offsetOf(timeZone, now) }))
    .toSorted(
      (first, second) =>
        first.offset.minutes - second.offset.minutes ||
        cityOf(first.timeZone).localeCompare(cityOf(second.timeZone)),
    )
    .map(({ timeZone, offset }) => ({
      value: timeZone,
      label: `(${offset.name}) ${cityOf(timeZone)}`,
      keywords: [timeZone, cityOf(timeZone), offset.name],
    }));
}

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
