const extensions = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp'};
export const imageTypes = Object.keys(extensions).join(',');
export const imageExtension = blob => extensions[blob.type];

function tag(data, offset, length) {
  return String.fromCharCode(...new Uint8Array(data.buffer, offset, length));
}

// Canvas represents a single, 8-bit sRGB frame. Keep richer source formats intact.
function ordinaryPng(data) {
  if (data.byteLength < 33 || data.getUint32(0) !== 0x89504e47 ||
      data.getUint32(4) !== 0x0d0a1a0a || data.getUint8(24) > 8) return false;
  for (let p = 8; p + 12 <= data.byteLength;) {
    const length = data.getUint32(p), name = tag(data, p + 4, 4);
    if (p + length + 12 > data.byteLength) return false;
    if (name === 'IDAT') return true;
    if (['acTL', 'iCCP', 'cICP', 'cLLi', 'mDCv', 'eXIf'].includes(name)) return false;
    if (name === 'gAMA' && (length !== 4 || data.getUint32(p + 8) !== 45455)) return false;
    if (name === 'cHRM') {
      const srgb = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
      if (length !== 32 || srgb.some((v,i) => data.getUint32(p + 8 + 4*i) !== v)) return false;
    }
    p += length + 12;
  }
  return false;
}

function ordinaryJpeg(data) {
  if (data.byteLength < 4 || data.getUint16(0) !== 0xffd8) return false;
  let ordinaryFrame = false;
  for (let p = 2; p + 4 <= data.byteLength;) {
    if (data.getUint8(p++) !== 0xff) return false;
    while (p < data.byteLength && data.getUint8(p) === 0xff) p++;
    if (p + 3 > data.byteLength) return false;
    const marker = data.getUint8(p++);
    if (marker === 0xda) return ordinaryFrame;
    const length = data.getUint16(p);
    if (length < 2 || p + length > data.byteLength) return false;
    // APP2 includes ICC and multi-picture/gain-map data. APP11 may contain HDR metadata.
    if (marker === 0xe2 || marker === 0xeb) return false;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      ordinaryFrame = length >= 8 && data.getUint8(p + 2) === 8 && [1,3].includes(data.getUint8(p + 7));
    }
    p += length;
  }
  return false;
}

// Only a static, unprofiled lossless WebP is a candidate for Photo 75.
function losslessWebP(data) {
  for (let p = 12; p + 8 <= data.byteLength;) {
    const name = tag(data, p, 4), length = data.getUint32(p + 4, true);
    if (p + 8 + length > data.byteLength) return false;
    if (name === 'VP8X' && (length !== 10 || (data.getUint8(p + 8) & 0x2a))) return false;
    if (name === 'VP8L') return true;
    if (name !== 'VP8X') return false;
    p += 8 + length + (length % 2);
  }
  return false;
}

function encodeWebP(source, photo) {
  return new Promise(resolve => {
    const worker = new Worker(new URL('./webp-worker.js?v=photo75', import.meta.url), {type: 'module'});
    const finish = blob => { clearTimeout(timeout); worker.terminate(); resolve(blob); };
    const timeout = setTimeout(() => finish(null), 120000);
    worker.onmessage = e => finish(e.data);
    worker.onmessageerror = () => finish(null);
    worker.onerror = e => { e.preventDefault(); finish(null); };
    try { worker.postMessage({source, photo}, [source]); } catch { finish(null); }
  });
}

export async function prepareImage(file, maxMiB) {
  if (!file || !Object.hasOwn(extensions, file.type) || file.size > maxMiB * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG, or WebP up to '+maxMiB+' MB.');
  }
  const header = new DataView(await file.slice(0, 12).arrayBuffer());
  const matches = header.byteLength === 12 && (
    (file.type === 'image/png' && header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a) ||
    (file.type === 'image/jpeg' && header.getUint16(0) === 0xffd8 && header.getUint8(2) === 0xff) ||
    (file.type === 'image/webp' && tag(header, 0, 4) === 'RIFF' && tag(header, 8, 4) === 'WEBP')
  );
  if (!matches) throw new Error('The selected file does not match its image format.');
  // Decode errors are upload errors. Only optional optimization failures fall back.
  return createImageBitmap(file);
}

export async function smallerWebP(original, bitmap, {photo = false, fromCanvas = false} = {}) {
  try {
    // WebP limits each dimension to 16383. Bound temporary memory for very large originals.
    const webp = original.type === 'image/webp';
    if ((webp && !photo) || bitmap.width > 16383 || bitmap.height > 16383 ||
        bitmap.width * bitmap.height > 64 * 1024 * 1024) return original;
    const data = new DataView(await original.arrayBuffer());
    const png = original.type === 'image/png';
    if (webp && !losslessWebP(data)) return original;
    if (png && !fromCanvas && !ordinaryPng(data)) return original;
    if (original.type === 'image/jpeg' && !ordinaryJpeg(data)) return original;
    // Decode PNG from its bytes so semitransparent edges never go through premultiplied canvas RGB.
    const rawPng = png && !photo;
    if (rawPng) bitmap.close();
    const candidate = await encodeWebP(rawPng ? data.buffer : bitmap, photo);
    return candidate?.type === 'image/webp' && candidate.size > 0 && candidate.size < original.size
      ? candidate : original;
  } catch {
    return original;
  } finally {
    bitmap.close();
  }
}
