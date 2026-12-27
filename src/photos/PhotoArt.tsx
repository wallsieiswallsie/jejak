import { SamplePhoto } from './markup.js';
import type { Photo } from '../model/archive.ts';
import { mediaId } from '../shared/media.js';
export function MediaImage({
  source,
  name,
  lazy = false,
}: {
  source: string | undefined;
  name: string;
  lazy?: boolean;
}) {
  const id = mediaId(source);
  return (
    <img
      key={id ?? source}
      data-media={id ?? undefined}
      src={id ? undefined : source}
      alt={name}
      loading={lazy ? 'lazy' : undefined}
      decoding={lazy ? 'async' : undefined}
      draggable={false}
    />
  );
}
export function PhotoArt({ photo, thumb = false }: { photo?: Photo; thumb?: boolean }) {
  if (!photo) return <div className="photo-art" />;
  if (typeof photo.sample === 'number') {
    return <SamplePhoto name={photo.name} sample={photo.sample} />;
  }
  return (
    <div className="photo-art">
      <MediaImage
        source={(thumb && photo.thumb) || photo.preview || photo.data}
        name={photo.name}
        lazy={thumb}
      />
    </div>
  );
}
