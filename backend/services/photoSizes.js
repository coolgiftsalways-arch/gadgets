// Phone-sized copies of product photos: /api/media/<id>?w=800
//
// Uploaded photos are often 300-400 KB. A phone needs far less, so the server makes a
// smaller WebP copy the first time it is asked for and keeps it in memory. The original
// photo in the database is never changed. If "sharp" can't be installed on the host,
// this returns null and the original photo is sent instead.
export const PHOTO_WIDTHS = [160, 480, 800, 1200];

const MAX_CACHE_BYTES = 24 * 1024 * 1024;
const cache = new Map(); // "sha-width" -> Buffer, oldest use first
const making = new Map(); // copies being made right now, so nobody makes one twice
let cachedBytes = 0;

let loading;
const loadSharp = () =>
  (loading ??= import("sharp")
    .then(({ default: sharp }) => {
      sharp.concurrency(1); // small servers: one photo at a time
      sharp.cache(false);
      return sharp;
    })
    .catch((error) => {
      console.warn("Photo resizing is off, full-size photos will be sent:", error.message);
      return null;
    }));

export async function resizedPhoto(key, width, original) {
  const id = `${key}-${width}`;
  const ready = cache.get(id);
  if (ready) {
    cache.delete(id); // move to the newest place
    cache.set(id, ready);
    return ready;
  }
  if (making.has(id)) return making.get(id);

  const work = (async () => {
    const sharp = await loadSharp();
    if (!sharp) return null;
    const small = await sharp(original)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 68 })
      .toBuffer();
    if (small.length >= original.length) return null; // already small enough
    cache.set(id, small);
    cachedBytes += small.length;
    for (const [oldest, data] of cache) {
      if (cachedBytes <= MAX_CACHE_BYTES) break;
      cache.delete(oldest);
      cachedBytes -= data.length;
    }
    return small;
  })()
    .catch((error) => {
      console.warn("Photo could not be resized:", error.message);
      return null;
    })
    .finally(() => making.delete(id));

  making.set(id, work);
  return work;
}
