'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAppServer } = require('../server');

async function startTempServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-expense-test-'));
  const dataFile = path.join(tempDir, 'expenses.json');
  const server = createAppServer({ dataFile });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    dataFile,
    cleanup: () =>
      new Promise((resolve) => {
        server.close(() => {
          fs.rmSync(tempDir, { recursive: true, force: true });
          resolve();
        });
      })
  };
}

test('API CRUD lifecycle, settings update, and CSV export', async () => {
  const ctx = await startTempServer();
  try {
    // 1. Clear seed data
    let res = await fetch(`${ctx.baseUrl}/api/clear`, { method: 'POST' });
    assert.equal(res.status, 200);

    // 2. Create an itemized grocery expense
    res = await fetch(`${ctx.baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Morning Grocery Run',
        category: 'groceries',
        date: '2026-12-09',
        paymentMethod: 'Cash',
        frequency: 'one-time',
        items: [
          { name: 'Milk', qty: 2, unit: 'L', unitPrice: 65 },
          { name: 'Bread', qty: 1, unit: 'pack', unitPrice: 45 }
        ]
      })
    });
    assert.equal(res.status, 201);
    const created = (await res.json()).expense;
    assert.equal(created.amount, 175);
    assert.equal(created.items.length, 2);

    // 3. Dashboard summary reflects created item
    res = await fetch(`${ctx.baseUrl}/api/dashboard?date=2026-12-09&period=daily`);
    assert.equal(res.status, 200);
    const dash = await res.json();
    assert.equal(dash.summary.daily.total, 175);
    assert.equal(dash.summary.daily.groceryTotal, 175);
    assert.equal(dash.expenses.length, 1);

    // 4. Update expense
    res = await fetch(`${ctx.baseUrl}/api/expenses/${created.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Updated Grocery Run',
        category: 'groceries',
        date: '2026-12-09',
        amount: 200,
        paymentMethod: 'Card',
        frequency: 'weekly',
        items: []
      })
    });
    assert.equal(res.status, 200);
    const updated = (await res.json()).expense;
    assert.equal(updated.amount, 200);
    assert.equal(updated.frequency, 'weekly');

    // 5. Update budgets & currency
    res = await fetch(`${ctx.baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: '$',
        budgets: { daily: 50, weekly: 300, monthly: 1200, grocery: 500 }
      })
    });
    assert.equal(res.status, 200);
    const settingsData = await res.json();
    assert.equal(settingsData.settings.currency, '$');
    assert.equal(settingsData.settings.budgets.monthly, 1200);

    // 6. Export CSV
    res = await fetch(`${ctx.baseUrl}/api/export.csv?date=2026-12-09&period=monthly`);
    assert.equal(res.status, 200);
    const csv = await res.text();
    assert.match(csv, /Updated Grocery Run/);

    // 7. AI quick-add & future mark-paid lifecycle
    res = await fetch(`${ctx.baseUrl}/api/ai/quick-add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'tea 25 and cab 150', date: '2026-12-09' })
    });
    assert.equal(res.status, 201);
    const aiCreated = await res.json();
    assert.equal(aiCreated.count, 2);

    res = await fetch(`${ctx.baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Future Current Bill',
        category: 'future',
        date: '2026-12-20',
        amount: 1600,
        status: 'planned'
      })
    });
    assert.equal(res.status, 201);
    const futureExp = (await res.json()).expense;
    assert.equal(futureExp.status, 'planned');

    res = await fetch(`${ctx.baseUrl}/api/expenses/${futureExp.id}/mark-paid`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: '2026-12-09' })
    });
    assert.equal(res.status, 200);
    const paidExp = (await res.json()).expense;
    assert.equal(paidExp.status, 'paid');

    // 8. Delete expense
    res = await fetch(`${ctx.baseUrl}/api/expenses/${created.id}`, { method: 'DELETE' });
    assert.equal(res.status, 200);

    res = await fetch(`${ctx.baseUrl}/api/expenses?date=2026-12-09&period=all`);
    const listAfterDelete = await res.json();
    assert.equal(listAfterDelete.expenses.length, 3);

    // 9. Backup and Restore round-trip
    res = await fetch(`${ctx.baseUrl}/api/backup`);
    assert.equal(res.status, 200);
    const backup = await res.json();
    assert.equal(backup.app, 'VittaNest');
    assert.equal(backup.expenses.length, 3);

    res = await fetch(`${ctx.baseUrl}/api/clear`, { method: 'POST' });
    assert.equal(res.status, 200);

    res = await fetch(`${ctx.baseUrl}/api/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backup)
    });
    assert.equal(res.status, 200);
    const restored = await res.json();
    assert.equal(restored.count, 3);

    // 9b. Auto-daily backup listing, manual create, download & restore by filename
    res = await fetch(`${ctx.baseUrl}/api/backups/create`, { method: 'POST' });
    assert.equal(res.status, 201);
    const createdBackup = await res.json();
    assert.ok(createdBackup.filename);
    assert.ok(createdBackup.backups.length >= 2); // auto daily + manual

    res = await fetch(`${ctx.baseUrl}/api/backups/${encodeURIComponent(createdBackup.filename)}/download`);
    assert.equal(res.status, 200);
    const downloadedBackup = await res.json();
    assert.equal(downloadedBackup.expenses.length, 3);

    res = await fetch(`${ctx.baseUrl}/api/backups/${encodeURIComponent(createdBackup.filename)}/restore`, {
      method: 'POST'
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).count, 3);

    // 10. Account settings & PIN/Fingerprint security lifecycle (never leak pinHash/pinSalt or raw bank details)
    res = await fetch(`${ctx.baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: {
          accountName: 'Joint Bank',
          accountHolderName: 'Vasanth',
          bankName: 'HDFC Bank',
          accountNumber: '987654321099',
          ifscCode: 'HDFC0001234',
          upiId: 'vasanth@okhdfcbank',
          openingBalance: 30000,
          cashInHand: 4000,
          emergencyReservePercent: 25
        }
      })
    });
    assert.equal(res.status, 200);
    const acctSettings = (await res.json()).settings;
    assert.equal(acctSettings.account.accountName, 'Joint Bank');
    assert.equal(acctSettings.account.accountNumber, undefined);
    assert.equal(acctSettings.account.accountNumberMasked, '•••• 1099');
    assert.equal(acctSettings.account.encryptedAtRest, true);
    assert.equal(acctSettings.security.pinHash, undefined);

    // Verify raw disk file encrypts account number, IFSC, and UPI ID
    const diskText = fs.readFileSync(ctx.dataFile, 'utf8');
    assert.equal(diskText.includes('987654321099'), false);
    assert.equal(diskText.includes('HDFC0001234'), false);
    assert.match(diskText, /enc:v1:/);

    res = await fetch(`${ctx.baseUrl}/api/security/pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '4321' })
    });
    assert.equal(res.status, 200);
    const pinData = await res.json();
    assert.equal(pinData.settings.security.lockEnabled, true);
    assert.equal(pinData.settings.security.hasPin, true);
    assert.ok(pinData.sessionToken);

    // Protected dashboard must reject requests without session token once locked
    res = await fetch(`${ctx.baseUrl}/api/dashboard?date=2026-12-09`);
    assert.equal(res.status, 401);

    // Wrong PIN fails
    res = await fetch(`${ctx.baseUrl}/api/security/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' })
    });
    assert.equal(res.status, 401);

    // Correct PIN returns sessionToken which unlocks protected endpoints
    res = await fetch(`${ctx.baseUrl}/api/security/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '4321' })
    });
    assert.equal(res.status, 200);
    const unlockData = await res.json();
    assert.ok(unlockData.sessionToken);

    res = await fetch(`${ctx.baseUrl}/api/dashboard?date=2026-12-09`, {
      headers: { 'x-session-token': unlockData.sessionToken }
    });
    assert.equal(res.status, 200);

    res = await fetch(`${ctx.baseUrl}/api/security/fingerprint`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': unlockData.sessionToken
      },
      body: JSON.stringify({ credentialId: 'test-bio-cred' })
    });
    assert.equal(res.status, 200);
    const bioRes = await res.json();
    assert.equal(bioRes.settings.security.fingerprintEnabled, true);

    res = await fetch(`${ctx.baseUrl}/api/security/fingerprint-only`, {
      method: 'POST',
      headers: { 'x-session-token': bioRes.sessionToken }
    });
    assert.equal(res.status, 200);
    const fpOnly = await res.json();
    assert.equal(fpOnly.settings.security.fingerprintEnabled, true);
    assert.equal(fpOnly.settings.security.hasPin, false);

    res = await fetch(`${ctx.baseUrl}/api/security/disable`, {
      method: 'POST',
      headers: { 'x-session-token': bioRes.sessionToken }
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).settings.security.lockEnabled, false);

    // Insurance due message settings persist and format alert messages
    res = await fetch(`${ctx.baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        insuranceAlerts: {
          enabled: true,
          leadDays: 10,
          recipientPhone: '9876543210',
          template: 'Custom Due: {policy} {currency}{amount} ({due_date})'
        },
        preferences: {
          themePreset: 'emerald',
          defaultPeriod: 'monthly',
          budgetAlertPercent: 90,
          salaryCycleDay: 5,
          hideBalances: true,
          compactMode: true,
          autoLockMinutes: 5,
          lockOnBackground: true
        }
      })
    });
    assert.equal(res.status, 200);
    const savedAlertSettings = await res.json();
    assert.equal(savedAlertSettings.settings.insuranceAlerts.leadDays, 10);
    assert.equal(savedAlertSettings.settings.insuranceAlerts.recipientPhone, '9876543210');
    assert.equal(savedAlertSettings.settings.preferences.themePreset, 'emerald');
    assert.equal(savedAlertSettings.settings.preferences.hideBalances, true);
    assert.equal(savedAlertSettings.settings.preferences.autoLockMinutes, 5);

    res = await fetch(`${ctx.baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Star Health Renewal',
        category: 'insurance_health',
        date: '2026-12-12',
        amount: 4500,
        status: 'planned'
      })
    });
    assert.equal(res.status, 201);

    res = await fetch(`${ctx.baseUrl}/api/dashboard?date=2026-12-09&period=monthly`);
    assert.equal(res.status, 200);
    const alertDash = await res.json();
    assert.ok(alertDash.insuranceAlerts.dueAlerts.some((a) => /Custom Due: Star Health Renewal/.test(a.message)));
    assert.ok(alertDash.categoryBoxes.shopping.online);
    assert.equal(alertDash.storageInfo.appName, 'VittaNest');
    assert.equal(alertDash.storageInfo.appVersion, '2.0.0');
    assert.ok(alertDash.storageInfo.totalBytes > 0);
  } finally {
    await ctx.cleanup();
  }
});
