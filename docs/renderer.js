import {clamp} from './world.js';

export class MapRenderer {
  constructor(canvas, world, images, catalog) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.images = images;
    this.catalog = catalog;
    this.layers = {forms: false, contour: false};
    this.overlays = [];
    for (const layer of catalog.layers) {
      this.layers[layer.id] = !layer.id.endsWith('-labels');
    }
    this.cam = {x: world.w / 2, y: world.h / 2, zoom: 1};

    const deviceLimit = matchMedia('(max-width:690px)').matches ? 2560 : 4096;
    this.plate = document.createElement('canvas');
    this.plate.width = Math.min(images.artwork.naturalWidth, deviceLimit);
    this.plate.height = Math.round(this.plate.width * catalog.size[1] / catalog.size[0]);
  }

  compose() {
    const {width, height} = this.plate;
    const ctx = this.plate.getContext('2d');
    const draw = image => {
      if (image) ctx.drawImage(image, 0, 0, width, height);
    };
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    draw(this.images.artwork);
    if (this.images.artworkDetail) {
      const [x, y, w, h] = this.catalog.artworkDetail.bounds;
      const [left, top] = this.catalog.origin;
      const sx = width / this.catalog.size[0], sy = height / this.catalog.size[1];
      ctx.drawImage(this.images.artworkDetail, (x-left)*sx, (y-top)*sy, w*sx, h*sy);
    }
    for (const art of this.overlays) {
      if (!this.layers[art.id]) continue;
      ctx.save();
      ctx.globalAlpha = art.opacity;
      ctx.drawImage(art.image, art.x*width/100, art.y*height/100, art.width*width/100, art.height*height/100);
      ctx.restore();
    }
    if (this.layers.forms) draw(this.images.forms);
    if (this.layers.contour) draw(this.images.contour);
    for (const layer of this.catalog.layers) {
      if (this.layers[layer.id]) draw(this.images[layer.id]);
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
    this.cam = {x: w / 2, y: h / 2, zoom: fill ? clamp(fillZoom, 1, 2.8) : 0.96};
  }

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
    this.cam.zoom = clamp(this.cam.zoom * factor, .52, 14);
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
