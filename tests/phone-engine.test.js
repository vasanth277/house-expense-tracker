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
  assert.equal(fullBackup.app, 'VittaNest');
  assert.ok(Array.isArray(fullBackup.expenses));

  // Download CSV export
  res = await engine.handleRequest('/api/export.csv', {
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 200);
  const csv = await res.text();
  assert.ok(csv.includes('Milk'));

  // Update insurance due alert template & preferences
  res = await engine.handleRequest('/api/settings', {
    method: 'PUT',
    headers: { 'x-session-token': pinRes.sessionToken },
    body: JSON.stringify({
      insuranceAlerts: { enabled: true, leadDays: 10, recipientPhone: '9876500000', template: 'DUE MSG: {policy} {amount}' },
      preferences: {
        themePreset: 'amber',
        language: 'ta',
        defaultPeriod: 'monthly',
        hideBalances: true,
        autoLockMinutes: 10,
        lockOnBackground: true,
        backupLocation: 'both',
        defaultPaymentMethod: 'Cash',
        taxTaggingEnabled: true
      }
    })
  });
  assert.equal(res.status, 200);
  const updatedPhoneSettings = (await res.json()).settings;
  assert.equal(updatedPhoneSettings.preferences.themePreset, 'amber');
  assert.equal(updatedPhoneSettings.preferences.language, 'ta');
  assert.equal(updatedPhoneSettings.preferences.backupLocation, 'both');
  assert.equal(updatedPhoneSettings.preferences.defaultPaymentMethod, 'Cash');
  assert.equal(updatedPhoneSettings.preferences.lockOnBackground, true);
  assert.equal(updatedPhoneSettings.preferences.hideBalances, true);
  assert.equal(updatedPhoneSettings.preferences.autoLockMinutes, 10);

  res = await engine.handleRequest('/api/dashboard?period=monthly', {
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 200);
  const phoneDash = await res.json();
  assert.ok(phoneDash.insuranceAlerts.dueAlerts.length >= 1);
  assert.match(phoneDash.insuranceAlerts.dueAlerts[0].message, /DUE MSG:/);
  assert.ok(phoneDash.categoryBoxes.shopping.online.monthly >= 1299);
  assert.equal(phoneDash.storageInfo.appName, 'VittaNest');
  assert.equal(phoneDash.storageInfo.appVersion, '2.0.0');
  assert.ok(phoneDash.storageInfo.totalBytes > 0);

  // Switch to Fingerprint-Only mode (clears PIN while keeping biometric lock)
  res = await engine.handleRequest('/api/security/fingerprint', {
    method: 'POST',
    headers: { 'x-session-token': pinRes.sessionToken },
    body: JSON.stringify({ credentialId: 'android-native-biometric' })
  });
  assert.equal(res.status, 200);
  res = await engine.handleRequest('/api/security/fingerprint-only', {
    method: 'POST',
    headers: { 'x-session-token': pinRes.sessionToken }
  });
  assert.equal(res.status, 200);
  const fpOnlyPhone = await res.json();
  assert.equal(fpOnlyPhone.settings.security.fingerprintEnabled, true);
  assert.equal(fpOnlyPhone.settings.security.hasPin, false);
});
