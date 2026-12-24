import {db, checked} from './campaign.js';
import {prepareImage, smallerWebP, imageExtension} from './image-optimizer.js';
export {imageTypes} from './image-optimizer.js';

const uploads = new WeakMap();
export function uploadImage(file) {
  if (!uploads.has(file)) {
    const task = upload(file).catch(error => { uploads.delete(file); throw error; });
    uploads.set(file, task);
  }
  return uploads.get(file);
}

async function upload(file) {
  const blob = await smallerWebP(file, await prepareImage(file, 25));
  const path = 'uploads/'+crypto.randomUUID()+'.'+imageExtension(blob);
  checked(await db.storage.from('atlas').upload(path, blob, {contentType: blob.type}));
  return path;
}
