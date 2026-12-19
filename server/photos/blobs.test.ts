import { afterEach, expect, test, vi } from 'vitest';
import { deletePhotoBlobs, type BlobDelFn } from './blobs.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

test('returns immediately without requiring tokens when refs are empty', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
  vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', '');
  const delFn = vi.fn<BlobDelFn>(async () => undefined);

  await deletePhotoBlobs([], { delFn });
  await deletePhotoBlobs(['', ''], { delFn });

  expect(delFn).not.toHaveBeenCalled();
});

test('fails closed when public photo URLs exist and BLOB_READ_WRITE_TOKEN is missing', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
  vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', 'priv-token');
  const delFn = vi.fn<BlobDelFn>(async () => undefined);

  await expect(
    deletePhotoBlobs(['https://store.public.blob.vercel-storage.com/a.webp', 'private/b.webp'], { delFn }),
  ).rejects.toThrow('Missing BLOB_READ_WRITE_TOKEN for public photo deletion');

  expect(delFn).not.toHaveBeenCalled();
});

test('fails closed when private photo keys exist and BLOB_PRIVATE_READ_WRITE_TOKEN is missing', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'pub-token');
  vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', '');
  const delFn = vi.fn<BlobDelFn>(async () => undefined);

  await expect(
    deletePhotoBlobs(['https://store.public.blob.vercel-storage.com/a.webp', 'private/b.webp'], { delFn }),
  ).rejects.toThrow('Missing BLOB_PRIVATE_READ_WRITE_TOKEN for private photo deletion');

  expect(delFn).not.toHaveBeenCalled();
});

test('deduplicates, drops empty strings, and deletes URLs and keys with their store tokens', async () => {
  const delFn = vi.fn<BlobDelFn>(async () => undefined);
  const urlA = 'https://store.public.blob.vercel-storage.com/a.webp';
  const urlB = 'https://store.public.blob.vercel-storage.com/b.webp';

  await deletePhotoBlobs([urlA, '', 'private/one.webp', urlA, urlB, 'private/one.webp'], {
    publicToken: 'pub-tok',
    privateToken: 'priv-tok',
    delFn,
  });

  expect(delFn).toHaveBeenCalledTimes(2);
  expect(delFn).toHaveBeenNthCalledWith(1, [urlA, urlB], { token: 'pub-tok' });
  expect(delFn).toHaveBeenNthCalledWith(2, ['private/one.webp'], { token: 'priv-tok' });
});

test('reads tokens from environment when options omit them and propagates deletion errors', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'env-pub');
  vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', 'env-priv');
  const delFn = vi
    .fn<BlobDelFn>()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('blob service unavailable'));

  await expect(
    deletePhotoBlobs(['https://store.public.blob.vercel-storage.com/a.webp', 'private/b.webp'], { delFn }),
  ).rejects.toThrow('blob service unavailable');

  expect(delFn).toHaveBeenNthCalledWith(1, ['https://store.public.blob.vercel-storage.com/a.webp'], { token: 'env-pub' });
  expect(delFn).toHaveBeenNthCalledWith(2, ['private/b.webp'], { token: 'env-priv' });
});
