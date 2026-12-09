'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhoneEngine } = require('../public/phone-engine');

test('phone-engine runs offline dashboard, expense CRUD, AI quick-add, PIN lock, and backup in phone database', async () => {
  const engine = createPhoneEngine();

  let res = await engine.handleRequest('/api/health');
  assert.equal(res.status, 200);
  const health = await res.json();
  assert.equal(health.mode, 'on-device');
  assert.equal(health.database, 'homeledger-phone-db');

  res = await engine.handleRequest('/api/dashboard?date=2026-12-09&period=weekly');
  assert.equal(res.status, 200);
  const dash = await res.json();
  assert.ok(dash.summary.monthly.incomeTotal >= 55000);
  assert.ok(dash.categoryBoxes.household);
  assert.ok(dash.spendPlan.totalAvailable > 0);

  res = await engine.handleRequest('/api/ai/quick-add', {
    method: 'POST',
    body: JSON.stringify({ text: 'tea 25 and cab 110', date: '2026-12-09' })
  });
  assert.equal(res.status, 201);
  const aiRes = await res.json();
  assert.equal(aiRes.count, 2);

  res = await engine.handleRequest('/api/security/pin', {
    method: 'POST',
    body: JSON.stringify({ pin: '1234' })
  });
  assert.equal(res.status, 200);
  const pinRes = await res.json();
  assert.equal(pinRes.settings.security.lockEnabled, true);

  // Blocked without token
  res = await engine.handleRequest('/api/dashboard?date=2026-12-09');
  assert.equal(res.status, 401);

  // Unlocked with token
  res = await engine.handleRequest('/api/dashboard?date=2026-12-09', {
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 200);

  // Create manual backup
  res = await engine.handleRequest('/api/backups/create', {
    method: 'POST',
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 201);
  assert.ok((await res.json()).backups.length >= 2);

  // Download full JSON backup
  res = await engine.handleRequest('/api/backup', {
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 200);
  const fullBackup = await res.json();
  assert.equal(fullBackup.app, 'HomeLedger');
  assert.ok(Array.isArray(fullBackup.expenses));

  // Download CSV export
  res = await engine.handleRequest('/api/export.csv', {
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 200);
  const csv = await res.text();
  assert.ok(csv.includes('Milk'));
});
