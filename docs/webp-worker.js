// Loaded only while an upload is being optimized. Each worker owns one encode.
import createEncoder from './vendor/webp_enc.js';
import {defaultOptions} from './vendor/webp-options.js';

async function sourcePixels(source) {
  if (source instanceof ArrayBuffer) {
    const png = await import('./vendor/squoosh_png.js');
    await png.default();
    return png.decode(new Uint8Array(source));
  }
  const canvas = new OffscreenCanvas(source.width, source.height);
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(source, 0, 0);
  source.close();
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 1;
  return pixels;
}

self.onmessage = async ({data: source}) => {
  try {
    const pixels = await sourcePixels(source);
    const encoder = await createEncoder({noInitialRun: true});
    const bytes = encoder.encode(pixels.data, pixels.width, pixels.height, {
      ...defaultOptions, lossless: 1, near_lossless: 100, exact: 1, low_memory: 1
    });
    self.postMessage(bytes ? new Blob([bytes], {type: 'image/webp'}) : null);
  } catch {
    self.postMessage(null);
  }
};
