'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  todayDateString,
  validateExpenseInput,
  roundMoney,
  DEFAULT_INSURANCE_ALERTS,
  DEFAULT_PREFERENCES,
  normalizeInsuranceAlertSettings,
  normalizePreferences
} = require('./calculator');

const DEFAULT_SETTINGS = {
  currency: '₹',
  budgets: {
    daily: 1200,
    weekly: 7500,
    monthly: 32000,
    grocery: 12000
  },
  account: {
    accountName: 'Primary Household Bank',
    accountHolderName: 'Household Owner',
    bankName: 'Primary Savings Bank',
    accountNumber: '',
    ifscCode: '',
    upiId: '',
    openingBalance: 25000,
    cashInHand: 2500,
    emergencyReservePercent: 20
  },
  security: {
    lockEnabled: false,
    fingerprintEnabled: false,
    webauthnCredentialId: null,
    pinHash: null,
    pinSalt: null
  },
  insuranceAlerts: { ...DEFAULT_INSURANCE_ALERTS },
  preferences: { ...DEFAULT_PREFERENCES }
};

function maskAccountNumber(val) {
  const clean = String(val || '').replace(/\s+/g, '');
  if (!clean) return 'Not set';
  if (clean.length <= 4) return clean;
  return `•••• ${clean.slice(-4)}`;
}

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
  const inThreeDays = offsetDate(baseDate, 3);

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
      title: 'Electricity / Current Bill',
      category: 'utilities',
      date: twoDaysAgo,
      amount: 2150,
      paymentMethod: 'UPI / Bank',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Monthly home electricity bill'
    },
    {
      type: 'expense',
      title: 'Family Health Insurance',
      category: 'insurance_health',
      date: twoDaysAgo,
      amount: 1250,
      paymentMethod: 'Auto-Debit',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Family floater health insurance'
    },
    {
      type: 'expense',
      title: 'Term Life Insurance',
      category: 'insurance_life',
      date: twoDaysAgo,
      amount: 600,
      paymentMethod: 'Auto-Debit',
      frequency: 'monthly',
      status: 'paid',
      notes: 'Term life protection plan'
    },
    {
      type: 'expense',
      title: 'Clothes & Store Shopping',
      category: 'shopping',
      date: threeDaysAgo,
      amount: 1490,
      paymentMethod: 'Card',
      frequency: 'one-time',
      status: 'paid',
      notes: 'Home essentials & apparel shopping'
    },
    {
      type: 'expense',
      title: 'Amazon Online Household Order',
      category: 'online_shopping',
      storeName: 'Amazon',
      date: yesterday,
      paymentMethod: 'UPI / Bank',
      frequency: 'one-time',
      status: 'paid',
      notes: 'Online order kitchen storage & accessories',
      items: [
        { name: 'Steel Storage Jars', qty: 2, unit: 'set', unitPrice: 450 },
        { name: 'Microfiber Mop Refill', qty: 1, unit: 'pcs', unitPrice: 399 }
      ]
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
      category: 'insurance_vehicle',
      date: inThreeDays,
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
    this.keyFilePath = path.join(path.dirname(filePath), '.secret.key');
    this.ensureInitialized();
  }

  _getEncryptionKey() {
    const dir = path.dirname(this.keyFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.keyFilePath)) {
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(this.keyFilePath, generated, { encoding: 'utf8', mode: 0o600 });
      return Buffer.from(generated, 'hex');
    }
    const hex = fs.readFileSync(this.keyFilePath, 'utf8').trim();
    return Buffer.from(hex, 'hex');
  }

  _encryptValue(plainText) {
    const str = String(plainText || '');
    if (!str) return '';
    if (str.startsWith('enc:v1:')) return str;
    const key = this._getEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  _decryptValue(storedText) {
    const str = String(storedText || '');
    if (!str) return '';
    if (!str.startsWith('enc:v1:')) return str;
    const parts = str.split(':');
    if (parts.length !== 5) return '';
    try {
      const key = this._getEncryptionKey();
      const iv = Buffer.from(parts[2], 'hex');
      const tag = Buffer.from(parts[3], 'hex');
      const data = Buffer.from(parts[4], 'hex');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      return '';
    }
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

  _normalizeSettings(rawSettings = {}) {
    const sec = rawSettings.security || {};
    const acct = rawSettings.account || {};
    const decAccountNum = this._decryptValue(acct.accountNumberEncrypted || acct.accountNumber || '');
    const decIfsc = this._decryptValue(acct.ifscEncrypted || acct.ifscCode || '');
    const decUpi = this._decryptValue(acct.upiEncrypted || acct.upiId || '');

    return {
      currency: rawSettings.currency || DEFAULT_SETTINGS.currency,
      budgets: {
        daily: roundMoney(rawSettings.budgets?.daily ?? DEFAULT_SETTINGS.budgets.daily),
        weekly: roundMoney(rawSettings.budgets?.weekly ?? DEFAULT_SETTINGS.budgets.weekly),
        monthly: roundMoney(rawSettings.budgets?.monthly ?? DEFAULT_SETTINGS.budgets.monthly),
        grocery: roundMoney(rawSettings.budgets?.grocery ?? DEFAULT_SETTINGS.budgets.grocery)
      },
      account: {
        accountName: String(acct.accountName || DEFAULT_SETTINGS.account.accountName).slice(0, 80),
        accountHolderName: String(acct.accountHolderName ?? DEFAULT_SETTINGS.account.accountHolderName).slice(0, 80),
        bankName: String(acct.bankName ?? DEFAULT_SETTINGS.account.bankName).slice(0, 80),
        accountNumber: String(decAccountNum).replace(/[^\dA-Za-z\s-]/g, '').slice(0, 28),
        ifscCode: String(decIfsc).trim().toUpperCase().slice(0, 20),
        upiId: String(decUpi).trim().slice(0, 80),
        openingBalance: roundMoney(acct.openingBalance ?? DEFAULT_SETTINGS.account.openingBalance),
        cashInHand: Math.max(0, roundMoney(acct.cashInHand ?? DEFAULT_SETTINGS.account.cashInHand)),
        emergencyReservePercent: Math.min(80, Math.max(0, Number(acct.emergencyReservePercent ?? DEFAULT_SETTINGS.account.emergencyReservePercent)))
      },
      security: {
        lockEnabled: Boolean(sec.lockEnabled),
        fingerprintEnabled: Boolean(sec.fingerprintEnabled),
        webauthnCredentialId: sec.webauthnCredentialId || null,
        pinHash: sec.pinHash || null,
        pinSalt: sec.pinSalt || null
      },
      insuranceAlerts: normalizeInsuranceAlertSettings(rawSettings.insuranceAlerts),
      preferences: normalizePreferences(rawSettings.preferences)
    };
  }

  _serializeSettingsForDisk(settings) {
    const acct = settings.account || {};
    return {
      currency: settings.currency,
      budgets: settings.budgets,
      account: {
        accountName: acct.accountName,
        accountHolderName: acct.accountHolderName,
        bankName: acct.bankName,
        accountNumberEncrypted: acct.accountNumber ? this._encryptValue(acct.accountNumber) : '',
        ifscEncrypted: acct.ifscCode ? this._encryptValue(acct.ifscCode) : '',
        upiEncrypted: acct.upiId ? this._encryptValue(acct.upiId) : '',
        openingBalance: acct.openingBalance,
        cashInHand: acct.cashInHand,
        emergencyReservePercent: acct.emergencyReservePercent
      },
      security: settings.security,
      insuranceAlerts: settings.insuranceAlerts,
      preferences: settings.preferences
    };
  }

  _publicSettings(fullSettings) {
    const { pinHash, pinSalt, ...restSecurity } = fullSettings.security;
    const { accountNumber, ...safeAcct } = fullSettings.account;
    return {
      currency: fullSettings.currency,
      budgets: fullSettings.budgets,
      account: {
        ...safeAcct,
        accountNumberMasked: maskAccountNumber(accountNumber),
        hasAccountNumber: Boolean(accountNumber),
        encryptedAtRest: true
      },
      security: {
        ...restSecurity,
        hasPin: Boolean(pinHash && pinSalt)
      },
      insuranceAlerts: fullSettings.insuranceAlerts || { ...DEFAULT_INSURANCE_ALERTS },
      preferences: fullSettings.preferences || { ...DEFAULT_PREFERENCES }
    };
  }

  _readData() {
    this.ensureInitialized();
    const raw = fs.readFileSync(this.filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      settings: this._normalizeSettings(parsed.settings),
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : []
    };
  }

  _writeData(data) {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const serialized = {
      settings: this._serializeSettingsForDisk(this._normalizeSettings(data.settings)),
      expenses: data.expenses
    };
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(serialized, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getAll() {
    const data = this._readData();
    return {
      settings: this._publicSettings(data.settings),
      expenses: data.expenses
    };
  }

  getExpenses() {
    return this._readData().expenses;
  }

  getSettings() {
    return this._publicSettings(this._readData().settings);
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

    const acct = payload.account || {};
    const nextAccount = {
      accountName: typeof acct.accountName === 'string' && acct.accountName.trim()
        ? acct.accountName.trim().slice(0, 80)
        : data.settings.account.accountName,
      accountHolderName: acct.accountHolderName !== undefined
        ? String(acct.accountHolderName || '').trim().slice(0, 80)
        : data.settings.account.accountHolderName,
      bankName: acct.bankName !== undefined
        ? String(acct.bankName || '').trim().slice(0, 80)
        : data.settings.account.bankName,
      accountNumber: (acct.accountNumber !== undefined && String(acct.accountNumber).trim() !== '')
        ? String(acct.accountNumber).replace(/[^\dA-Za-z\s-]/g, '').trim().slice(0, 28)
        : (acct.clearAccountNumber ? '' : data.settings.account.accountNumber),
      ifscCode: acct.ifscCode !== undefined
        ? String(acct.ifscCode || '').trim().toUpperCase().slice(0, 20)
        : data.settings.account.ifscCode,
      upiId: acct.upiId !== undefined
        ? String(acct.upiId || '').trim().slice(0, 80)
        : data.settings.account.upiId,
      openingBalance: acct.openingBalance !== undefined ? roundMoney(acct.openingBalance) : data.settings.account.openingBalance,
      cashInHand: acct.cashInHand !== undefined ? Math.max(0, roundMoney(acct.cashInHand)) : data.settings.account.cashInHand,
      emergencyReservePercent: acct.emergencyReservePercent !== undefined
        ? Math.min(80, Math.max(0, Number(acct.emergencyReservePercent)))
        : data.settings.account.emergencyReservePercent
    };

    const sec = payload.security || {};
    const nextSecurity = {
      ...data.settings.security,
      lockEnabled: sec.lockEnabled !== undefined ? Boolean(sec.lockEnabled) : data.settings.security.lockEnabled,
      fingerprintEnabled: sec.fingerprintEnabled !== undefined ? Boolean(sec.fingerprintEnabled) : data.settings.security.fingerprintEnabled,
      webauthnCredentialId: sec.webauthnCredentialId !== undefined ? sec.webauthnCredentialId : data.settings.security.webauthnCredentialId
    };

    const nextInsuranceAlerts = payload.insuranceAlerts
      ? normalizeInsuranceAlertSettings({
          ...data.settings.insuranceAlerts,
          ...payload.insuranceAlerts
        })
      : data.settings.insuranceAlerts;

    const nextPreferences = payload.preferences
      ? normalizePreferences({
          ...data.settings.preferences,
          ...payload.preferences
        })
      : data.settings.preferences;

    data.settings = {
      currency: nextCurrency,
      budgets: nextBudgets,
      account: nextAccount,
      security: nextSecurity,
      insuranceAlerts: nextInsuranceAlerts,
      preferences: nextPreferences
    };
    this._writeData(data);
    return this._publicSettings(data.settings);
  }

  setSecurityPin(pin) {
    const strPin = String(pin || '').trim();
    if (!/^\d{4,6}$/.test(strPin)) {
      throw new Error('Security PIN must be 4 to 6 digits.');
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(strPin, salt, 32).toString('hex');
    const data = this._readData();
    data.settings.security.pinSalt = salt;
    data.settings.security.pinHash = hash;
    data.settings.security.lockEnabled = true;
    data.settings.preferences = {
      ...data.settings.preferences,
      lockOnBackground: true
    };
    this._writeData(data);
    return this._publicSettings(data.settings);
  }

  verifySecurityPin(pin) {
    const strPin = String(pin || '').trim();
    const data = this._readData();
    const { pinSalt, pinHash } = data.settings.security;
    if (!pinSalt || !pinHash) {
      return false;
    }
    const candidate = crypto.scryptSync(strPin, pinSalt, 32);
    const stored = Buffer.from(pinHash, 'hex');
    if (candidate.length !== stored.length) return false;
    return crypto.timingSafeEqual(candidate, stored);
  }

  disableSecurityLock() {
    const data = this._readData();
    data.settings.security.lockEnabled = false;
    data.settings.security.fingerprintEnabled = false;
    data.settings.security.webauthnCredentialId = null;
    this._writeData(data);
    return this._publicSettings(data.settings);
  }

  clearPinKeepFingerprint() {
    const data = this._readData();
    if (!data.settings.security.fingerprintEnabled) {
      throw new Error('Register Fingerprint Lock first before switching to Fingerprint-Only mode.');
    }
    data.settings.security.pinHash = null;
    data.settings.security.pinSalt = null;
    data.settings.security.lockEnabled = true;
    this._writeData(data);
    return this._publicSettings(data.settings);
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

  createBackupSnapshot(prefix = 'manual') {
    const data = this._readData();
    const backupsDir = path.join(path.dirname(this.filePath), 'backups');
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safePrefix = String(prefix || 'manual').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `vittanest-${safePrefix}-${stamp}.json`;
    const snapshot = {
      app: 'VittaNest',
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      settings: this._publicSettings(data.settings),
      expenses: data.expenses
    };
    const backupFile = path.join(backupsDir, filename);
    fs.writeFileSync(backupFile, JSON.stringify(snapshot, null, 2), 'utf8');
    this._pruneOldBackups(backupsDir, 30);
    return { filename, snapshot, backupFile };
  }

  getStorageInfo() {
    this.ensureInitialized();
    const dataStat = fs.existsSync(this.filePath) ? fs.statSync(this.filePath) : { size: 0 };
    const backups = this.listBackups();
    const backupsBytes = backups.reduce((acc, b) => acc + (b.sizeBytes || 0), 0);
    const data = this._readData();
    const loc = data.settings.preferences?.backupLocation || 'phone_vault';
    const backupsDir = path.join(path.dirname(this.filePath), 'backups');
    return {
      appName: 'VittaNest',
      appVersion: '2.0.0',
      entriesCount: data.expenses.length,
      dataBytes: dataStat.size || 0,
      backupsCount: backups.length,
      backupsBytes,
      totalBytes: (dataStat.size || 0) + backupsBytes,
      storagePath: this.filePath,
      backupPath: loc === 'downloads_file' ? 'Device Downloads (.json)' : (loc === 'both' ? `${backupsDir} + Downloads` : backupsDir)
    };
  }

  _pruneOldBackups(backupsDir, keep = 30) {
    try {
      const files = fs.readdirSync(backupsDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          const full = path.join(backupsDir, f);
          return { name: f, full, mtime: fs.statSync(full).mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of files.slice(keep)) {
        fs.unlinkSync(old.full);
      }
    } catch { /* ignore */ }
  }

  ensureDailyBackup() {
    const backupsDir = path.join(path.dirname(this.filePath), 'backups');
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const todayPrefix = `homeledger-daily-${todayDateString()}`;
    const existing = fs.readdirSync(backupsDir).some((f) => f.startsWith(todayPrefix));
    if (!existing) {
      this.createBackupSnapshot('daily');
    }
  }

  listBackups() {
    const backupsDir = path.join(path.dirname(this.filePath), 'backups');
    if (!fs.existsSync(backupsDir)) {
      return [];
    }
    return fs.readdirSync(backupsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const full = path.join(backupsDir, f);
        const stat = fs.statSync(full);
        return {
          filename: f,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          kind: f.includes('-daily-') ? 'Auto Daily' : 'Manual'
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getBackupFilePath(filename) {
    const safeName = path.basename(String(filename || ''));
    if (!safeName || !safeName.endsWith('.json')) {
      throw new Error('Invalid backup filename.');
    }
    const backupsDir = path.resolve(path.dirname(this.filePath), 'backups');
    const target = path.resolve(backupsDir, safeName);
    if (!target.startsWith(backupsDir + path.sep) || !fs.existsSync(target)) {
      return null;
    }
    return target;
  }

  restoreFromBackupFile(filename) {
    const target = this.getBackupFilePath(filename);
    if (!target) {
      return null;
    }
    const raw = fs.readFileSync(target, 'utf8');
    const parsed = JSON.parse(raw);
    return this.restoreFromBackup(parsed);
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
      ...current.settings,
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
  buildSampleExpenses,
  maskAccountNumber
};
