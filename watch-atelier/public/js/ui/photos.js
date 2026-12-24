// Reference photos: resized in the browser to at most 1024 px JPEG before anything else sees them.
const ACCEPT = /^image\/(jpeg|png|webp|gif)$/;
const BY_NAME = /\.(jpe?g|png|webp|gif)$/i; // some drags and pastes arrive without a type
export const PHOTO_TYPES = 'JPEG, PNG, WebP or GIF';

export const isPhoto = (file) => Boolean(file) && (ACCEPT.test(file.type) || (!file.type && BY_NAME.test(file.name ?? '')));
export const imageFiles = (list) => [...(list ?? [])].filter(isPhoto);

async function viaImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function decode(file) {
  if (window.createImageBitmap) try { return await createImageBitmap(file); } catch { /* try the other way */ }
  return viaImage(file);
}

function draw(source, max, quality) {
  const width = source.naturalWidth || source.width, height = source.naturalHeight || source.height;
  if (!width || !height) throw new Error('empty');
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // transparent areas would otherwise turn black in JPEG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', quality);
  if (!url.startsWith('data:image/jpeg')) throw new Error('not drawn');
  return url;
}

/** @returns {Promise<{full:string, thumb:string, name:string}>} data URLs */
export async function preparePhoto(file) {
  if (!isPhoto(file)) throw new Error(`Please use a ${PHOTO_TYPES} photo.`);
  if (!file.size) throw new Error('That file is empty.');
  if (file.size > 25_000_000) throw new Error('That photo is too large (25 MB at most).');
  let source;
  try { source = await decode(file); } catch { throw new Error('That photo could not be read. It may be damaged; please try another.'); }
  try {
    return { full: draw(source, 1024, 0.85), thumb: draw(source, 168, 0.7), name: file.name || 'Pasted photo' };
  } catch {
    throw new Error('That photo could not be prepared. Please try another.');
  } finally {
    source.close?.();
  }
}

export function toBlob(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
}
