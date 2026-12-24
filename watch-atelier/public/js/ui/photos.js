// Reference photos: resized in the browser to at most 1024 px JPEG before anything else sees them.
const ACCEPT = /^image\/(jpeg|png|webp|gif)$/;

export const imageFiles = (list) => [...(list ?? [])].filter((f) => ACCEPT.test(f.type));

async function decode(file) {
  if (window.createImageBitmap) return createImageBitmap(file);
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function draw(source, max, quality) {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // transparent areas would otherwise turn black in JPEG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** @returns {Promise<{full:string, thumb:string, name:string}>} data URLs */
export async function preparePhoto(file) {
  if (!ACCEPT.test(file.type)) throw new Error('Please use a JPEG, PNG, WebP or GIF photo.');
  if (file.size > 25_000_000) throw new Error('That photo is too large (25 MB at most).');
  let source;
  try { source = await decode(file); } catch { throw new Error('That photo could not be read.'); }
  return { full: draw(source, 1024, 0.85), thumb: draw(source, 144, 0.7), name: file.name || 'Pasted photo' };
}

export function toBlob(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
}
