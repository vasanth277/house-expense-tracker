'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  todayDateString,
  validateExpenseInput,
  roundMoney
} = require('./calculator');

const DEFAULT_SETTINGS = {
  currency: '₹',
  budgets: {
    daily: 1200,
    weekly: 7500,
    monthly: 32000,
    grocery: 12000
  }
};

function offsetDate(baseDateStr, deltaDays) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function buildSampleExpenses(baseDate = todayDateString()) {
  const [year, month] = baseDate.split('-').map(Number);
  const firstOfMonth = `${year}-${String(month).padStart(2, '0')}-01`;
  const yesterday = offsetDate(baseDate, -1);
  const twoDaysAgo = offsetDate(baseDate, -2);
  const threeDaysAgo = offsetDate(baseDate, -3);
  const inFiveDays = offsetDate(baseDate, 5);
  const inTwelveDays = offsetDate(baseDate, 12);

  const nowIso = new Date().toISOString();

  const rawSamples = [
    {
      type: 'income',
      title: 'Monthly Salary Credit',
      category: 'salary',
      date: firstOfMonth,
      amount: 55000,
      paymentMethod: 'UPI / Bank',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Primary monthly household salary'
    },
    {
      type: 'expense',
      title: 'Fresh Market Weekly Groceries',
      category: 'groceries',
      date: baseDate,
      paymentMethod: 'UPI / Bank',
      frequency: 'weekly',
      status: 'paid',
      notes: 'Fresh produce and pantry restock',
      items: [
        { name: 'Basmati Rice', qty: 5, unit: 'kg', unitPrice: 110 },
        { name: 'Tomatoes & Onions', qty: 3, unit: 'kg', unitPrice: 45 },
        { name: 'Cooking Oil', qty: 2, unit: 'L', unitPrice: 165 },
        { name: 'Eggs (Tray of 12)', qty: 2, unit: 'tray', unitPrice: 95 }
      ]
    },
    {
      type: 'expense',
      title: 'Morning Milk, Bread & Curd',
      category: 'daily',
      date: baseDate,
      amount: 145,
      paymentMethod: 'Cash',
      frequency: 'daily',
      status: 'paid',
      notes: 'Local dairy booth'
    },
    {
      type: 'expense',
      title: 'Tea, Snacks & Auto Fare',
      category: 'petty',
      date: baseDate,
      amount: 85,
      paymentMethod: 'Cash',
      frequency: 'one-time',
      status: 'paid',
      notes: 'Small daily cash expenses'
    },
    {
      type: 'expense',
      title: 'Metro & Fuel Commute',
      category: 'travel',
      date: yesterday,
      amount: 420,
      paymentMethod: 'UPI / Bank',
      frequency: 'weekly',
      status: 'paid',
      notes: 'Work commute & scooter fuel'
    },
    {
      type: 'expense',
      title: 'Fruits & Greens Basket',
      category: 'groceries',
      date: yesterday,
      paymentMethod: 'UPI / Bank',
      frequency: 'one-time',
      status: 'paid',
      notes: 'Neighborhood vegetable vendor',
      items: [
        { name: 'Apples', qty: 1.5, unit: 'kg', unitPrice: 180 },
        { name: 'Spinach & Coriander', qty: 3, unit: 'bunch', unitPrice: 25 },
        { name: 'Bananas', qty: 1, unit: 'dozen', unitPrice: 60 }
      ]
    },
    {
      type: 'expense',
      title: 'Current Bill (Electricity)',
      category: 'utilities',
      date: twoDaysAgo,
      amount: 2150,
      paymentMethod: 'UPI / Bank',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Monthly home electricity / current bill'
    },
    {
      type: 'expense',
      title: 'Family Health & Term Insurance',
      category: 'insurance',
      date: twoDaysAgo,
      amount: 1850,
      paymentMethod: 'Auto-Debit',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Monthly health & term insurance premium'
    },
    {
      type: 'expense',
      title: 'Pharmacy & First Aid',
      category: 'health',
      date: threeDaysAgo,
      amount: 480,
      paymentMethod: 'Card',
      frequency: 'one-time',
      status: 'paid',
      notes: 'Multivitamins and bandages'
    },
    {
      type: 'expense',
      title: 'House Rent & Maintenance',
      category: 'housing',
      date: firstOfMonth,
      amount: 14500,
      paymentMethod: 'UPI / Bank',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Monthly apartment rent and society charges'
    },
    {
      type: 'expense',
      title: 'Fiber Internet & Wi-Fi',
      category: 'utilities',
      date: firstOfMonth,
      amount: 999,
      paymentMethod: 'Card',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Home broadband plan'
    },
    {
      type: 'expense',
      title: 'SIP Mutual Fund Savings',
      category: 'savings',
      date: firstOfMonth,
      amount: 5000,
      paymentMethod: 'Auto-Debit',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Monthly systematic investment plan'
    },
    {
      type: 'expense',
      title: 'Planned Weekend Family Trip',
      category: 'travel',
      date: inFiveDays,
      amount: 3500,
      paymentMethod: 'Card',
      frequency: 'one-time',
      status: 'planned',
      notes: 'Future travel tickets & fuel budget'
    },
    {
      type: 'expense',
      title: 'Upcoming Vehicle Insurance Renewal',
      category: 'insurance',
      date: inTwelveDays,
      amount: 2800,
      paymentMethod: 'UPI / Bank',
      frequency: 'yearly',
      status: 'planned',
      notes: 'Annual bike & car insurance renewal'
    }
  ];

  return rawSamples.map((sample, index) => {
    const validated = validateExpenseInput(sample);
    return {
      id: `exp_seed_${index + 1}`,
      ...validated,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  });
}

class ExpenseStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.ensureInitialized();
  }

  ensureInitialized() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      const initialData = {
        settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
        expenses: buildSampleExpenses()
      };
      this._writeData(initialData);
    }
  }

  _readData() {
    this.ensureInitialized();
    const raw = fs.readFileSync(this.filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      settings: {
        currency: parsed.settings?.currency || DEFAULT_SETTINGS.currency,
        budgets: {
          daily: roundMoney(parsed.settings?.budgets?.daily ?? DEFAULT_SETTINGS.budgets.daily),
          weekly: roundMoney(parsed.settings?.budgets?.weekly ?? DEFAULT_SETTINGS.budgets.weekly),
          monthly: roundMoney(parsed.settings?.budgets?.monthly ?? DEFAULT_SETTINGS.budgets.monthly),
          grocery: roundMoney(parsed.settings?.budgets?.grocery ?? DEFAULT_SETTINGS.budgets.grocery)
        }
      },
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : []
    };
  }

  _writeData(data) {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getAll() {
    return this._readData();
  }

  getExpenses() {
    return this._readData().expenses;
  }

  getSettings() {
    return this._readData().settings;
  }

  addExpense(payload) {
    const validated = validateExpenseInput(payload);
    const data = this._readData();
    const nowIso = new Date().toISOString();
    const record = {
      id: `exp_${crypto.randomUUID().slice(0, 12)}`,
      ...validated,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    data.expenses.push(record);
    this._writeData(data);
    return record;
  }

  updateExpense(id, payload) {
    const data = this._readData();
    const idx = data.expenses.findIndex((e) => e.id === id);
    if (idx === -1) {
      return null;
    }
    const validated = validateExpenseInput(payload);
    const updated = {
      ...data.expenses[idx],
      ...validated,
      id,
      updatedAt: new Date().toISOString()
    };
    data.expenses[idx] = updated;
    this._writeData(data);
    return updated;
  }

  markExpensePaid(id, paidDate = todayDateString()) {
    const data = this._readData();
    const idx = data.expenses.findIndex((e) => e.id === id);
    if (idx === -1) {
      return null;
    }
    const existing = data.expenses[idx];
    const nextCategory = existing.category === 'future' ? 'other' : existing.category;
    const updated = {
      ...existing,
      status: 'paid',
      category: nextCategory,
      date: paidDate || existing.date,
      updatedAt: new Date().toISOString()
    };
    data.expenses[idx] = updated;
    this._writeData(data);
    return updated;
  }

  deleteExpense(id) {
    const data = this._readData();
    const before = data.expenses.length;
    data.expenses = data.expenses.filter((e) => e.id !== id);
    if (data.expenses.length === before) {
      return false;
    }
    this._writeData(data);
    return true;
  }

  updateSettings(payload) {
    const data = this._readData();
    const nextCurrency = typeof payload.currency === 'string' && payload.currency.trim()
      ? payload.currency.trim().slice(0, 6)
      : data.settings.currency;

    const budgets = payload.budgets || {};
    const nextBudgets = {
      daily: budgets.daily !== undefined ? Math.max(0, roundMoney(budgets.daily)) : data.settings.budgets.daily,
      weekly: budgets.weekly !== undefined ? Math.max(0, roundMoney(budgets.weekly)) : data.settings.budgets.weekly,
      monthly: budgets.monthly !== undefined ? Math.max(0, roundMoney(budgets.monthly)) : data.settings.budgets.monthly,
      grocery: budgets.grocery !== undefined ? Math.max(0, roundMoney(budgets.grocery)) : data.settings.budgets.grocery
    };

    data.settings = {
      currency: nextCurrency,
      budgets: nextBudgets
    };
    this._writeData(data);
    return data.settings;
  }

  clearExpenses() {
    const data = this._readData();
    data.expenses = [];
    this._writeData(data);
    return data;
  }

  seedSampleData() {
    const data = this._readData();
    data.expenses = buildSampleExpenses();
    this._writeData(data);
    return data;
  }

  createBackupSnapshot() {
    const data = this._readData();
    const backupsDir = path.join(path.dirname(this.filePath), 'backups');
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const snapshot = {
      app: 'HomeLedger',
      version: 1,
      exportedAt: new Date().toISOString(),
      ...data
    };
    const backupFile = path.join(backupsDir, `homeledger-backup-${stamp}.json`);
    fs.writeFileSync(backupFile, JSON.stringify(snapshot, null, 2), 'utf8');
    return { snapshot, backupFile };
  }

  restoreFromBackup(payload) {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.expenses)) {
      throw new Error('Invalid backup payload: expenses array is required.');
    }
    const validatedExpenses = payload.expenses.map((item) => {
      const clean = validateExpenseInput(item);
      return {
        id: item.id || `exp_${crypto.randomUUID().slice(0, 12)}`,
        ...clean,
        createdAt: item.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    });
    const current = this._readData();
    const nextSettings = payload.settings ? {
      currency: payload.settings.currency || current.settings.currency,
      budgets: {
        daily: roundMoney(payload.settings.budgets?.daily ?? current.settings.budgets.daily),
        weekly: roundMoney(payload.settings.budgets?.weekly ?? current.settings.budgets.weekly),
        monthly: roundMoney(payload.settings.budgets?.monthly ?? current.settings.budgets.monthly),
        grocery: roundMoney(payload.settings.budgets?.grocery ?? current.settings.budgets.grocery)
      }
    } : current.settings;

    const restored = { settings: nextSettings, expenses: validatedExpenses };
    this._writeData(restored);
    return restored;
  }
}

module.exports = {
  ExpenseStore,
  DEFAULT_SETTINGS,
  buildSampleExpenses
};
