import { commonZones } from './time.js';

export function zones(selected) {
  const known = commonZones.map(([zone, name]) => [zone, name + ' · ' + zone.split('/')[1]]);
  const rest = (Intl.supportedValuesOf?.('timeZone') ?? []).filter(
    (z) => !commonZones.some(([zone]) => zone === z),
  );
  const all = [
    ...known,
    ['UTC', 'UTC'],
    ...rest.filter((z) => z !== 'UTC').map((z) => [z, z.replaceAll('_', ' ')]),
  ];
  if (selected && !all.some(([z]) => z === selected))
    all.unshift([selected, /^[+-]/.test(selected) ? 'UTC' + selected : selected]);
  return all;
}
