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
    assert.equal(backup.app, 'HomeLedger');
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
  } finally {
    await ctx.cleanup();
  }
});
