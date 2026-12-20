import { test } from 'vitest';
import assert from './vitestAssert';
import { exteriorForEnterable, LAGOS_HERITAGE, transitBodyForAsset } from '../world/heritageMeshes';

test('Lagos doors use Surulere compounds, and the kanal houses stay off the street', () => {
  const home = exteriorForEnterable('lagos', 'residence', { x: -18, width: 11.5, depth: 10.5, height: 11.5 });
  assert.ok(home.url.includes('ng-face-me-i-face-you-unfurnished.glb'));
  assert.equal(home.url.includes('kanal'), false);

  const office = exteriorForEnterable('lagos', 'office', { x: -19, width: 12, depth: 11, height: 17 });
  assert.ok(office.url.includes('ng-block-of-flats-3storey-unfurnished.glb'));

  const london = exteriorForEnterable('london', 'residence', { x: 16, width: 10, depth: 10, height: 9 });
  assert.ok(london.url.includes('/japa/models/quaternius/'));
});

test('danfo, keke and korope use the textured Lagos bodies', () => {
  assert.ok(transitBodyForAsset('veh:lagos_danfo_v1')?.url.endsWith('lagos-danfo-bus.glb'));
  assert.ok(transitBodyForAsset('veh:lagos_keke_v1')?.url.endsWith('keke-napep.glb'));
  assert.ok(transitBodyForAsset('veh:lagos_korope_v1')?.url.endsWith('korope-bus.glb'));
  assert.equal(transitBodyForAsset('veh:sedan_city_v1'), null);
});

test('Lagos road dressing uses the extra Surulere pieces, not another copy of the plain 2-lane', () => {
  assert.ok(LAGOS_HERITAGE.junction.endsWith('ng-road-rk-junction-pad-8m.glb'));
  assert.ok(LAGOS_HERITAGE.busBay.endsWith('ng-road-rk-bus-bay-10m.glb'));
  assert.ok(LAGOS_HERITAGE.drain.endsWith('ng-road-rk-edge-open-drain.glb'));
  assert.ok(LAGOS_HERITAGE.zebra.endsWith('ng-road-rk-zebra-worn-7m.glb'));
  assert.notEqual(LAGOS_HERITAGE.roadResidential, LAGOS_HERITAGE.road2Lane);
});
