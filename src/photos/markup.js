import { createElement } from 'react';

// Shared sample art is also rendered by the Node escaping test.
export function SamplePhoto({ name, sample }) {
  const position = ['0% 0%', '100% 0%', '0% 100%', '100% 100%'][sample];
  return createElement('div', {
    className: 'photo-art sample-photo',
    role: 'img',
    'aria-label': name,
    style: { backgroundSize: '200% 200%', backgroundPosition: position },
  });
}
