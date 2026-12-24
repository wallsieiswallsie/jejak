import { localDate } from '../model/core.js';

export { validDate } from './valid-date.js';

export const dateKey = () => localDate();

export const dateLabel = (d) =>
  new Date(d + 'T12:00:00').toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
