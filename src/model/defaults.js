import { labelItem, photoItem, tapeItem, textItem } from './items.js';
import { clone, uid } from '../shared/helpers.js';

export const demoAlbum = { id: 'demoTravel', name: 'Bandung — contoh' };
export const demos = [
  {
    id: 'demo1',
    name: 'Morning in the hills',
    sample: 0,
    date: '2026-11-22',
    album: 'demoTravel',
    isDemo: true,
  },
  {
    id: 'demo2',
    name: 'A small café',
    sample: 1,
    date: '2026-11-22',
    album: 'demoTravel',
    isDemo: true,
  },
  {
    id: 'demo3',
    name: 'Quiet streets',
    sample: 2,
    date: '2026-11-22',
    album: 'demoTravel',
    isDemo: true,
  },
  {
    id: 'demo4',
    name: 'Evening sky',
    sample: 3,
    date: '2026-11-22',
    album: 'demoTravel',
    isDemo: true,
  },
];

export const defaultState = () => ({
  places: [],
  visits: [],
  tracks: [],
  photos: clone(demos),
  albums: [
    { ...demoAlbum },
    {
      id: 'travel',
      name: 'Perjalanan',
    },
    {
      id: 'daily',
      name: 'Daily life',
    },
    {
      id: 'campus',
      name: 'Kampus & organisasi',
    },
  ],
  journals: [
    {
      id: 'demoJournal',
      name: 'Bandung, perlahan...',
      cover: '#465d48',
      paper: 'plain',
      pageColor: '#fff9e9',
      isDemo: true,
      spreads: [
        {
          id: uid(),
          title: 'A slow morning',
          items: [
            textItem(0, 8, 6, 85, '22 NOVEMBER 2026', 3.2, 'typewriter', '#7e8c6d'),
            textItem(0, 8, 12, 85, 'Di antara\nhijau dan hening', 10.2, 'italic', '#3f5745', -1),
            photoItem(0, 12, 35, 73, 'demo1', 'somewhere in the hills...', -4),
            tapeItem(0, 32, 33, 33, '#cbbb91', -8),
            textItem(
              0,
              10,
              83,
              80,
              'Kadang, yang kita perlukan hanyalah berjalan pelan.',
              6.1,
              'hand',
              '#685d49',
              -2,
            ),
            textItem(1, 9, 6, 83, 'Little things, big feelings.', 7.5, 'hand', '#577657', -2),
            photoItem(1, 13, 17, 69, 'demo2', 'coffee & quiet thoughts', 3),
            tapeItem(1, 32, 16, 30, '#baab87', 5),
            textItem(
              1,
              9,
              60,
              43,
              'Hari ini aku memilih menikmati hal kecil. Udara pagi, kopi hangat, dan berjalan tanpa terburu-buru.',
              5.9,
              'hand',
              '#685849',
              -1,
            ),
            photoItem(1, 54, 61, 39, 'demo3', 'little streets', 7),
            labelItem(1, 57, 88, 35, 'SLOW DAYS', '#8b9877', -2),
          ],
        },
        {
          id: uid(),
          title: 'Golden hour',
          items: [
            textItem(0, 9, 7, 82, 'Golden hour', 12, 'italic', '#415b46'),
            photoItem(0, 11, 26, 77, 'demo4', 'sunset on the way home', -3),
            tapeItem(0, 32, 24, 30, '#ceb68c', 6),
            textItem(0, 12, 82, 75, 'Apa yang kamu ingat dari hari ini?', 6.5, 'hand', '#766a54'),
            textItem(1, 11, 8, 80, 'Dear journal...', 10, 'hand', '#46624b'),
            textItem(1, 11, 24, 80, 'Tulis ceritamu di sini.', 7.5, 'hand', '#71654f'),
          ],
        },
      ],
    },
  ],
  active: 'demoJournal',
  spread: 0,
});
