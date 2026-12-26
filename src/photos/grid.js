// Kelipatan jumlah kolom 5, 4, 3 dan 2, jadi setiap potongan mengisi baris penuh.
const chunkSize = 60;
const direct = 120;

let chunks = [];
let layout = '';
let observer = null;

const cardsOf = (photos, card) => photos.map(card).join('');

function fill(chunk) {
  if (chunk.shown) return;
  chunk.element.innerHTML = chunk.html;
  chunk.element.style.height = '';
  chunk.shown = true;
}

// Tinggi terakhir dipertahankan supaya posisi gulir tidak bergeser.
function empty(chunk) {
  if (!chunk.shown || chunk.element.contains(document.activeElement)) return;
  chunk.element.style.height = chunk.element.offsetHeight + 'px';
  chunk.element.replaceChildren();
  chunk.shown = false;
}

function estimate(chunk, sample) {
  const columns = getComputedStyle(sample).gridTemplateColumns.split(' ').length;
  const gap = parseFloat(getComputedStyle(sample).rowGap) || 0;
  const row = sample.firstElementChild?.offsetHeight ?? 200;
  const rows = Math.ceil(chunk.photos.length / columns);
  chunk.element.style.height = rows * row + (rows - 1) * gap + 'px';
}

function reset(container) {
  observer?.disconnect();
  observer = null;
  chunks = [];
  layout = '';
  container.replaceChildren();
}

// Daftar kecil memakai DOM biasa. Daftar besar hanya menggambar potongan di sekitar layar.
export function renderGrid(container, groups, card) {
  const total = groups.reduce((n, group) => n + group.photos.length, 0);
  if (total <= direct) {
    reset(container);
    container.innerHTML = groups
      .map(
        ({ title, photos }) =>
          (title ? '<h2 class="archive-group">' + title + '</h2>' : '') +
          '<div class="archive-cards">' +
          cardsOf(photos, card) +
          '</div>',
      )
      .join('');
    return;
  }
  const parts = groups.flatMap(({ title, photos }) =>
    Array.from({ length: Math.ceil(photos.length / chunkSize) }, (_, i) => ({
      title: i ? null : title,
      photos: photos.slice(i * chunkSize, (i + 1) * chunkSize),
    })),
  );
  const shape = JSON.stringify(parts.map((part) => [part.title, part.photos.length]));
  if (shape === layout && chunks[0]?.element.parentNode === container) {
    parts.forEach((part, i) => {
      const chunk = chunks[i];
      const html = cardsOf(part.photos, card);
      if (html === chunk.html) return;
      chunk.photos = part.photos;
      chunk.html = html;
      if (chunk.shown) chunk.element.innerHTML = html;
    });
    return;
  }
  const scroll = document.scrollingElement?.scrollTop ?? 0;
  reset(container);
  layout = shape;
  for (const { title, photos } of parts) {
    if (title) {
      const heading = document.createElement('h2');
      heading.className = 'archive-group';
      heading.textContent = title;
      container.append(heading);
    }
    const element = document.createElement('div');
    element.className = 'archive-cards archive-chunk';
    container.append(element);
    chunks.push({ element, photos, html: cardsOf(photos, card), shown: false });
  }
  fill(chunks[0]);
  for (const chunk of chunks.slice(1)) estimate(chunk, chunks[0].element);
  if (document.scrollingElement) document.scrollingElement.scrollTop = scroll;
  observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const chunk = chunks.find((item) => item.element === target);
        if (!chunk) continue;
        if (isIntersecting) fill(chunk);
        else empty(chunk);
      }
    },
    { rootMargin: '900px' },
  );
  chunks.forEach((chunk) => observer.observe(chunk.element));
}

export function clearGrid(container) {
  reset(container);
}

// Lebar layar mengubah tinggi baris. Potongan kosong memakai taksiran baru.
export function bindGrid() {
  window.addEventListener('resize', () => {
    const sample = chunks.find((chunk) => chunk.shown)?.element;
    if (!sample) return;
    for (const chunk of chunks) if (!chunk.shown) estimate(chunk, sample);
  });
}
