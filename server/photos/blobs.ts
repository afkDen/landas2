import { del } from '@vercel/blob';

export type BlobDelFn = typeof del;
export type BlobDeleter = (refs: string[]) => Promise<void>;

/**
 * Deletes photo objects from both the public and private Vercel Blob stores.
 * Fails closed when a store has objects to remove and its token is missing, so
 * database cleanup callers never drop rows whose Blob files could not be deleted.
 */
export async function deletePhotoBlobs(
  refs: readonly string[],
  opts?: { publicToken?: string; privateToken?: string; delFn?: BlobDelFn },
): Promise<void> {
  const unique = [...new Set(refs.filter((r) => r.length > 0))];
  if (unique.length === 0) return;

  const urls = unique.filter((r) => r.startsWith('https://'));
  const keys = unique.filter((r) => !r.startsWith('https://'));

  const publicToken = opts?.publicToken ?? process.env.BLOB_READ_WRITE_TOKEN;
  const privateToken = opts?.privateToken ?? process.env.BLOB_PRIVATE_READ_WRITE_TOKEN;

  if (urls.length > 0 && !publicToken?.trim()) {
    throw new Error('Missing BLOB_READ_WRITE_TOKEN for public photo deletion');
  }
  if (keys.length > 0 && !privateToken?.trim()) {
    throw new Error('Missing BLOB_PRIVATE_READ_WRITE_TOKEN for private photo deletion');
  }

  const fn = opts?.delFn ?? del;
  if (urls.length > 0) await fn(urls, { token: publicToken });
  if (keys.length > 0) await fn(keys, { token: privateToken });
}
