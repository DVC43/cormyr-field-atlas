import assert from 'node:assert/strict';
import {iconSize} from '../docs/place-icon-size.js';

const legacy = {name:'Suzail'};
const inherited = {icon_min_px:null,icon_max_px:null};
const capital = {icon_min_px:36,icon_max_px:110};
const fixed = {icon_min_px:48,icon_max_px:48};
for (const zoom of [0.5,1,2,3,5,6,14]) {
  const original = 36.4 * Math.sqrt(Math.min(6,Math.max(1,zoom)));
  assert.equal(iconSize(zoom,legacy),original);
  assert.equal(iconSize(zoom,inherited),original);
  assert.equal(iconSize(zoom,fixed),48);
  assert.equal(iconSize(zoom,legacy,capital),iconSize(zoom,capital));
  assert.equal(iconSize(zoom,inherited,capital),iconSize(zoom,capital));
  assert.equal(iconSize(zoom,fixed,capital),48);
  assert.equal(iconSize(zoom,inherited,inherited),original);
  assert.equal(iconSize(zoom,inherited,legacy),original);
}
assert.equal(iconSize(0.5,capital),36);
assert.equal(iconSize(1,capital),36);
assert.equal(iconSize(6,capital),110);
assert.equal(iconSize(14,capital),110);
assert.equal(Math.round(iconSize(3,capital)),73);
assert.ok(iconSize(2,capital) < iconSize(3,capital) && iconSize(3,capital) < iconSize(4,capital));
console.log('Atlas, legend, and placed icon zoom sizes verified.');
