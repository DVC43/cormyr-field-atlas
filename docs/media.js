import {db, checked} from './campaign.js';

export const imageTypes = 'image/png,image/jpeg,image/webp';
const uploads = new WeakMap();
export async function uploadImage(file) {
  if (uploads.has(file)) return uploads.get(file);
  const ext = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file?.type];
  if (!ext || file.size > 25*1024*1024) throw new Error('Choose a PNG, JPEG, or WebP up to 25 MB.');
  const bitmap = await createImageBitmap(file);
  bitmap.close();
  const path = 'uploads/'+crypto.randomUUID()+'.'+ext;
  checked(await db.storage.from('atlas').upload(path,file,{contentType:file.type}));
  uploads.set(file,path);
  return path;
}
