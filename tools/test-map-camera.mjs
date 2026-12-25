import assert from 'node:assert/strict';
import {MapRenderer} from '../docs/renderer.js';

const view = Object.assign(Object.create(MapRenderer.prototype), {
  world: {w: 1000, h: 500}, canvas: {}, cam: {x: 500, y: 250, zoom: 1},
  layers: {base: true, relief: true}, minZoom: 0.5, maxZoom: 8,
  overlays: [
    {id: 'base', x: 0, y: 0, width: 100, height: 100, opacity: 1},
    {id: 'relief', x: -10, y: 20, width: 60, height: 100, opacity: 1}
  ]
});

view.resize(800, 400, 2);
view.centerOn(500, 250, 2);
view.pan(9999, 9999);
assert.deepEqual(view.worldAt(0, 0), [0, 0]);
view.pan(-9999, -9999);
assert.deepEqual(view.worldAt(800, 400), [1000, 500]);

// Keep the point under the pointer fixed until a map edge limits the camera.
view.centerOn(500, 250, 2);
const anchor = view.worldAt(320, 160);
view.zoom(2, 320, 160);
assert.deepEqual(view.worldAt(320, 160), anchor);
view.zoom(0.01, 0, 0);
view.pan(9999, -9999);
assert.deepEqual(view.cam, {x: 500, y: 250, zoom: 0.5});
assert.deepEqual(view.project(0, 0), [200, 100]);

// A new visible base can be offset and clipped by the plate.
view.layers.base = false;
view.centerOn(1000, 0, 4);
assert.deepEqual(view.mapBounds, [0, 100, 500, 500]);
assert.deepEqual(view.worldAt(800, 0), [500, 100]);
view.resize(400, 800, 3);
view.pan(-9999, -9999);
assert.equal(view.cam.y, 300); // Artwork fits vertically only.
assert.equal(view.worldAt(400, 400)[0], 500);
view.setLimits(0.5, 1);
assert.deepEqual(view.cam, {x: 250, y: 300, zoom: 1});
view.overlays[1].opacity = 0;
view.home();
assert.deepEqual(view.cam, {x: 500, y: 250, zoom: 0.96});
console.log('Camera edges, cursor zoom, centered margins, layer changes, and viewport resizing passed.');
