'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { generateQrMatrix, renderQrSvg, buildUpiLinks } = require('../public/qr');

test('buildUpiLinks produces standard NPCI UPI and app deep links', () => {
  const links = buildUpiLinks({
    pa: 'merchant@okicici',
    pn: 'Kirana Store',
    am: 350.5,
    tn: 'Grocery payment'
  });
  assert.match(links.upiUri, /^upi:\/\/pay\?/);
  assert.match(links.upiUri, /pa=merchant%40okicici/);
  assert.match(links.upiUri, /am=350\.50/);
  assert.match(links.upiUri, /cu=INR/);
  assert.match(links.gpayUri, /^tez:\/\/upi\/pay\?/);
  assert.match(links.phonepeUri, /^phonepe:\/\/pay\?/);
  assert.match(links.paytmUri, /^paytmmp:\/\/pay\?/);
});

test('generateQrMatrix and renderQrSvg produce valid QR SVG for UPI URI', () => {
  const uri = 'upi://pay?pa=merchant@okicici&pn=Kirana+Store&am=350.50&cu=INR&tn=Groceries';
  const matrix = generateQrMatrix(uri);
  assert.ok(matrix.size >= 21);
  assert.equal(matrix.modules.length, matrix.size);
  // Top-left 7x7 finder outer ring must be dark
  assert.equal(matrix.modules[0][0], 1);
  assert.equal(matrix.modules[0][6], 1);
  assert.equal(matrix.modules[6][0], 1);
  assert.equal(matrix.modules[3][3], 1);

  const svg = renderQrSvg(uri, 184);
  assert.match(svg, /^<svg /);
  assert.match(svg, /aria-label="UPI Payment QR Code"/);
});
