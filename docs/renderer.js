import {clamp} from './world.js';

export class MapRenderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.images = {};
    this.layers = {contour: false};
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
    if (this.layers.contour && this.useGrid && this.images.contour) {
      ctx.drawImage(this.images.contour,0,0,width,height);
    }
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.scaleBase = Math.min(w / this.world.w, h / this.world.h);
  }

  home(fill = false) {
    const {w, h} = this.world;
    const fillZoom = Math.max(this.w / w, this.h / h) / this.scaleBase;
    this.cam = {x: w / 2, y: h / 2, zoom: this.limitZoom(fill ? clamp(fillZoom, 1, 2.8) : 0.96)};
  }

  limitZoom(value){return clamp(value,this.minZoom,this.maxZoom)}
  setLimits(min,max){this.minZoom=min;this.maxZoom=max;this.cam.zoom=this.limitZoom(this.cam.zoom)}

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

  pan(dx, dy) {
    const {w, h} = this.world;
    this.cam.x = clamp(this.cam.x - dx / this.scale, -w * .12, w * 1.12);
    this.cam.y = clamp(this.cam.y - dy / this.scale, -h * .12, h * 1.12);
  }

  zoom(factor, x = this.w / 2, y = this.h / 2) {
    const before = this.worldAt(x, y);
    this.cam.zoom = this.limitZoom(this.cam.zoom * factor);
    const after = this.worldAt(x, y);
    this.cam.x = clamp(this.cam.x + before[0] - after[0], 0, this.world.w);
    this.cam.y = clamp(this.cam.y + before[1] - after[1], 0, this.world.h);
  }

  draw() {
    const {ctx, dpr} = this;
    const [left, top] = this.project(0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.drawImage(this.plate, left, top, this.world.w * this.scale, this.world.h * this.scale);
  }
}
