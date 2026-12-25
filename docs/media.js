import {db, checked} from './campaign.js';
import {prepareImage, smallerWebP, imageExtension} from './image-optimizer.js';
export {imageTypes} from './image-optimizer.js';

const uploads = new WeakMap();
const storageLimitMiB = 25;

export function uploadImage(file, kind = 'image') {
  let variants = uploads.get(file);
  if (!variants) {
    variants = new Map();
    uploads.set(file, variants);
  }
  if (!variants.has(kind)) {
    const task = upload(file, kind).catch(error => { variants.delete(kind); throw error; });
    variants.set(kind, task);
  }
  return variants.get(kind);
}

async function upload(file, kind) {
  const isLayer = kind === 'relief' || kind === 'lettering';
  const bitmap = await prepareImage(file, isLayer ? 128 : storageLimitMiB);
  const blob = await smallerWebP(file, bitmap, {photo: kind === 'relief'});
  if (blob.size > storageLimitMiB * 1024 * 1024) {
    throw new Error('This layer still exceeds the 25 MiB storage limit. Choose a smaller source or export a smaller file at the same dimensions.');
  }
  const path = 'uploads/'+crypto.randomUUID()+'.'+imageExtension(blob);
  checked(await db.storage.from('atlas').upload(path, blob, {contentType: blob.type}));
  return path;
}
