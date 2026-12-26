import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  paginateListObjectsV2,
} from '@aws-sdk/client-s3';
import { checkKey, managedKey, prefix } from './keys.js';

export function s3Storage(config, bucket) {
  const client = new S3Client({
    ...config,
    forcePathStyle: true,
    maxAttempts: 2,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    requestHandler: { connectionTimeout: 3000, requestTimeout: 15000, throwOnRequestTimeout: true },
  });
  const target = (key) => ({ Bucket: bucket, Key: checkKey(key) });

  return {
    provider: 's3',
    async stat(key) {
      const { ContentLength, ETag } = await client.send(new HeadObjectCommand(target(key)));
      return { size: ContentLength, version: ETag ?? null };
    },
    async put(key, bytes, mime) {
      const { ETag } = await client.send(
        new PutObjectCommand({
          ...target(key),
          Body: bytes,
          ContentType: mime,
          IfNoneMatch: '*',
        }),
      );
      return { key, version: ETag ?? null };
    },
    async get(key, size) {
      const { Body, ContentLength } = await client.send(new GetObjectCommand(target(key)));
      try {
        if (ContentLength !== size) throw new Error('Ukuran objek berubah.');
        return Buffer.from(await Body.transformToByteArray());
      } finally {
        Body.destroy();
      }
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand(target(key)));
    },
    async *list() {
      const pages = paginateListObjectsV2(
        { client, stopOnSameToken: true },
        { Bucket: bucket, Prefix: prefix },
      );
      for await (const page of pages) {
        for (const { Key, LastModified } of page.Contents ?? []) {
          if (managedKey(Key)) yield { key: Key, modified: LastModified };
        }
      }
    },
    close: () => client.destroy(),
  };
}
