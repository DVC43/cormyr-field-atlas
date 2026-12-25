import {clamp} from './world.js';

function boundedCenter(value, start, end, viewportSpan) {
  if (viewportSpan >= end - start) return (start + end) / 2;
  const half = viewportSpan / 2;
  return clamp(value, start + half, end - half);
}

export class MapRenderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.layers = {borders:true,roads:true,labels:true};
    this.overlays = [];
    this.minZoom=.52;this.maxZoom=14;
    this.cam = {x: world.w / 2, y: world.h / 2, zoom: 1};

    const deviceLimit = matchMedia('(max-width:690px)').matches ? 2560 : 4096;
    this.plate = document.createElement('canvas');
    this.plate.width = deviceLimit;
    this.plate.height = Math.round(this.plate.width * world.h / world.w);
  }

  compose() {
    const {width, height} = this.plate;
    const ctx = this.plate.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    for (const art of this.overlays) {
      if (!this.layers[art.id]) continue;
      ctx.save();
      ctx.globalAlpha = art.opacity;
      ctx.drawImage(art.image, art.x*width/100, art.y*height/100, art.width*width/100, art.height*height/100);
      ctx.restore();
    }
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.scaleBase = Math.min(w / this.world.w, h / this.world.h);
    this.centerOn(this.cam.x, this.cam.y);
  }

  home(fill = false) {
    const {w, h} = this.world;
    const fillZoom = Math.max(this.w / w, this.h / h) / this.scaleBase;
    const [left, top, right, bottom] = this.mapBounds;
    this.centerOn((left + right) / 2, (top + bottom) / 2, fill ? clamp(fillZoom, 1, 2.8) : 0.96);
  }

  limitZoom(value){return clamp(value,this.minZoom,this.maxZoom)}
  setLimits(min,max){this.minZoom=min;this.maxZoom=max;this.centerOn(this.cam.x,this.cam.y)}

  get scale() {
    return this.scaleBase * this.cam.zoom;
  }

  project(x, y) {
    return [this.w / 2 + (x - this.cam.x) * this.scale, this.h / 2 + (y - this.cam.y) * this.scale];
  }

  worldAt(x, y) {
    return [this.cam.x + (x - this.w / 2) / this.scale, this.cam.y + (y - this.h / 2) / this.scale];
  }

  inside([x, y]) {
    return this.world.inside(x, y);
  }

  get baseArtwork() {
    return this.overlays.find(art => this.layers[art.id] && art.opacity > 0);
  }

  get mapBounds() {
    const {w, h} = this.world;
    const art = this.baseArtwork;
    if (art) {
      // Artwork outside the plate is clipped by compose().
      const left = Math.max(0, art.x * w / 100);
      const top = Math.max(0, art.y * h / 100);
      const right = Math.min(w, (art.x + art.width) * w / 100);
      const bottom = Math.min(h, (art.y + art.height) * h / 100);
      if (left < right && top < bottom) return [left, top, right, bottom];
    }
    return [0, 0, w, h];
  }

  centerOn(x, y, zoom = this.cam.zoom) {
    this.cam.zoom = this.limitZoom(zoom);
    const scale = this.scale;
    if (!scale) return; // Initial artwork and campaign limits can load before layout.
    const [left, top, right, bottom] = this.mapBounds;
    this.cam.x = boundedCenter(x, left, right, this.w / scale);
    this.cam.y = boundedCenter(y, top, bottom, this.h / scale);
  }

  pan(dx, dy) {
    this.centerOn(this.cam.x - dx / this.scale, this.cam.y - dy / this.scale);
  }

  zoom(factor, x = this.w / 2, y = this.h / 2) {
    const before = this.worldAt(x, y);
    this.cam.zoom = this.limitZoom(this.cam.zoom * factor);
    const after = this.worldAt(x, y);
    this.centerOn(this.cam.x + before[0] - after[0], this.cam.y + before[1] - after[1]);
  }

  draw() {
    const {ctx, dpr} = this;
    const [left, top] = this.project(0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.drawImage(this.plate, left, top, this.world.w * this.scale, this.world.h * this.scale);
  }
}
