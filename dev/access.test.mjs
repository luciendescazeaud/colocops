// node --test dev/*.test.mjs — accès à la coloc : protégé par le code coloc, valeurs venues des variables d'environnement.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.COLOC_CODE = 'test-local';
const { default: accessApi } = await import('../api/access.js');
const call = (headers = { 'x-coloc-code': 'test-local' }) => { const res = { statusCode: 200, h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } }; accessApi({ method: 'GET', headers }, res); return res; };

test('accès : code coloc obligatoire, pas de cache, valeurs absentes = non configuré', () => {
  delete process.env.ACCESS_QR; delete process.env.ACCESS_BOX1; delete process.env.ACCESS_BOX2;
  assert.equal(call({}).statusCode, 401);
  assert.deepEqual(call().body, { qr: null, boxes: [] });
  process.env.ACCESS_QR = 'data:image/png;base64,iVBORw0KGgo='; process.env.ACCESS_BOX1 = '1234'; process.env.ACCESS_BOX2_LABEL = 'Boîte du portail'; process.env.ACCESS_BOX2 = '5678';
  const r = call();
  assert.equal(r.h['Cache-Control'], 'no-store, private');
  assert.equal(r.body.qr, process.env.ACCESS_QR);
  assert.deepEqual(r.body.boxes, [{ label: 'Boîte à clés n°1', code: '1234' }, { label: 'Boîte du portail', code: '5678' }]);
  process.env.ACCESS_QR = 'javascript:alert(1)';
  assert.equal(call().body.qr, null, 'seule une image en data URL est acceptée');
});
