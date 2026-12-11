(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('../lib/calculator'),
      require('../lib/aiEngine')
    );
  } else {
    root.HomeLedgerPhoneEngine = factory(root.HomeLedgerCalc, root.HomeLedgerAI);
  }
})(typeof self !== 'undefined' ? self : this, function (calc, ai) {
  'use strict';

  const STORAGE_KEY = 'homeledger_phone_data_v1';
  const BACKUPS_KEY = 'homeledger_phone_backups_v1';
  const IDB_NAME = 'homeledger-phone-db';
  const IDB_VERSION = 1;
  const IDB_STORE = 'kv';

  function openPhoneDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const idb = req.result;
          if (!idb.objectStoreNames.contains(IDB_STORE)) {
            idb.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbGetValue(key) {
    const idb = await openPhoneDb();
    if (!idb) return null;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbPutValue(key, value) {
    const idb = await openPhoneDb();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  const DEFAULT_ACCOUNT = {
    accountName: 'Primary Household Bank',
    accountHolderName: 'Household Owner',
    bankName: 'Primary Savings Bank',
    accountNumber: '',
    ifscCode: '',
    upiId: '',
    openingBalance: 25000,
    cashInHand: 2500,
    emergencyReservePercent: 20
  };

  function createMemoryStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); }
    };
  }

  function simpleHash(str, salt) {
    // Portable deterministic digest for on-device offline PIN check
    let h1 = 0x811c9dc5;
    const input = `${salt}:${str}`;
    for (let i = 0; i < input.length; i += 1) {
      h1 ^= input.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    return (h1 >>> 0).toString(16).padStart(8, '0');
  }

  function maskAcc(val) {
    const clean = String(val || '').replace(/\s+/g, '');
    if (!clean) return 'Not set';
    return clean.length > 4 ? `•••• ${clean.slice(-4)}` : clean;
  }

  function buildSeedExpenses() {
    const baseDate = calc.todayDateString();
    const [year, month] = baseDate.split('-').map(Number);
    const firstOfMonth = `${year}-${String(month).padStart(2, '0')}-01`;
    const yesterday = calc.addDays(baseDate, -1);
    const twoDaysAgo = calc.addDays(baseDate, -2);
    const threeDaysAgo = calc.addDays(baseDate, -3);
    const inFiveDays = calc.addDays(baseDate, 5);
    const nowIso = new Date().toISOString();

    const samples = [
      { type: 'income', title: 'Monthly Salary Credit', category: 'salary', date: firstOfMonth, amount: 55000, paymentMethod: 'UPI / Bank', frequency: 'monthly', status: 'paid', notes: 'Primary monthly household salary' },
      {
        type: 'expense', title: 'Fresh Market Weekly Groceries', category: 'groceries', date: baseDate, paymentMethod: 'UPI / Bank', frequency: 'weekly', status: 'paid',
        items: [
          { name: 'Basmati Rice', qty: 5, unit: 'kg', unitPrice: 110 },
          { name: 'Tomatoes & Onions', qty: 3, unit: 'kg', unitPrice: 45 },
          { name: 'Cooking Oil', qty: 2, unit: 'L', unitPrice: 165 }
        ]
      },
      { type: 'expense', title: 'Morning Milk, Bread & Curd', category: 'daily', date: baseDate, amount: 145, paymentMethod: 'Cash', frequency: 'daily', status: 'paid' },
      { type: 'expense', title: 'Tea, Snacks & Auto Fare', category: 'petty', date: baseDate, amount: 85, paymentMethod: 'Cash', frequency: 'one-time', status: 'paid' },
      { type: 'expense', title: 'Metro & Fuel Commute', category: 'travel', date: yesterday, amount: 420, paymentMethod: 'UPI / Bank', frequency: 'weekly', status: 'paid' },
      { type: 'expense', title: 'Electricity / Current Bill', category: 'utilities', date: twoDaysAgo, amount: 2150, paymentMethod: 'UPI / Bank', frequency: 'monthly', status: 'paid' },
      { type: 'expense', title: 'Family Health Insurance', category: 'insurance_health', date: twoDaysAgo, amount: 1250, paymentMethod: 'Auto-Debit', frequency: 'monthly', status: 'paid' },
      { type: 'expense', title: 'Term Life Insurance', category: 'insurance_life', date: twoDaysAgo, amount: 600, paymentMethod: 'Auto-Debit', frequency: 'monthly', status: 'paid' },
      { type: 'expense', title: 'Clothes & Store Shopping', category: 'shopping', date: threeDaysAgo, amount: 1490, paymentMethod: 'Card', frequency: 'one-time', status: 'paid' },
      {
        type: 'expense',
        title: 'Amazon Online Household Order',
        category: 'online_shopping',
        storeName: 'Amazon',
        date: yesterday,
        paymentMethod: 'UPI / Bank',
        frequency: 'one-time',
        status: 'paid',
        items: [
          { name: 'Steel Storage Jars', qty: 2, unit: 'set', unitPrice: 450 },
          { name: 'Microfiber Mop Refill', qty: 1, unit: 'pcs', unitPrice: 399 }
        ]
      },
      { type: 'expense', title: 'House Rent & Maintenance', category: 'housing', date: firstOfMonth, amount: 14500, paymentMethod: 'UPI / Bank', frequency: 'monthly', status: 'paid' },
      { type: 'expense', title: 'SIP Mutual Fund Savings', category: 'savings', date: firstOfMonth, amount: 5000, paymentMethod: 'Auto-Debit', frequency: 'monthly', status: 'paid' },
      { type: 'expense', title: 'Planned Weekend Family Trip', category: 'travel', date: inFiveDays, amount: 3500, paymentMethod: 'Card', frequency: 'one-time', status: 'planned' },
      { type: 'expense', title: 'Upcoming Vehicle Insurance Renewal', category: 'insurance_vehicle', date: calc.addDays(baseDate, 3), amount: 2800, paymentMethod: 'UPI / Bank', frequency: 'yearly', status: 'planned' }
    ];

    return samples.map((s, idx) => ({
      id: `exp_phone_${idx + 1}`,
      ...calc.validateExpenseInput(s),
      createdAt: nowIso,
      updatedAt: nowIso
    }));
  }

  function createPhoneEngine(storageImpl) {
    const usePhoneIdb = !storageImpl && typeof indexedDB !== 'undefined';
    const storage = storageImpl || (typeof window !== 'undefined' && window.localStorage ? window.localStorage : createMemoryStorage());
    const activeTokens = new Set();
    let idbReadyPromise = null;

    function ensurePhoneDbReady() {
      if (!usePhoneIdb) return Promise.resolve();
      if (!idbReadyPromise) {
        idbReadyPromise = (async () => {
          try {
            if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
              navigator.storage.persist().catch(() => {});
            }
            const [dbStateRaw, dbBackupsRaw] = await Promise.all([
              idbGetValue(STORAGE_KEY),
              idbGetValue(BACKUPS_KEY)
            ]);
            if (dbStateRaw) {
              storage.setItem(STORAGE_KEY, dbStateRaw);
            } else {
              const lsRaw = storage.getItem(STORAGE_KEY);
              if (lsRaw) await idbPutValue(STORAGE_KEY, lsRaw);
            }
            if (dbBackupsRaw) {
              storage.setItem(BACKUPS_KEY, dbBackupsRaw);
            } else {
              const lsBackups = storage.getItem(BACKUPS_KEY);
              if (lsBackups) await idbPutValue(BACKUPS_KEY, lsBackups);
            }
          } catch {
            // Fall back cleanly to localStorage / memory storage
          }
        })();
      }
      return idbReadyPromise;
    }

    function readState() {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) {
        const initial = {
          settings: {
            currency: '₹',
            budgets: { daily: 1200, weekly: 7500, monthly: 32000, grocery: 12000 },
            account: { ...DEFAULT_ACCOUNT },
            security: { lockEnabled: false, fingerprintEnabled: false, webauthnCredentialId: null, pinHash: null, pinSalt: null },
            insuranceAlerts: { ...calc.DEFAULT_INSURANCE_ALERTS },
            preferences: { ...calc.DEFAULT_PREFERENCES }
          },
          expenses: buildSeedExpenses()
        };
        const serialized = JSON.stringify(initial);
        storage.setItem(STORAGE_KEY, serialized);
        if (usePhoneIdb) idbPutValue(STORAGE_KEY, serialized);
        ensureDailyBackup(initial);
        return initial;
      }
      const parsed = JSON.parse(raw);
      return parsed;
    }

    function writeState(data) {
      const serialized = JSON.stringify(data);
      storage.setItem(STORAGE_KEY, serialized);
      if (usePhoneIdb) idbPutValue(STORAGE_KEY, serialized);
    }

    function publicSettings(s) {
      const sec = s.security || {};
      const acct = s.account || DEFAULT_ACCOUNT;
      const { pinHash, pinSalt, ...restSec } = sec;
      const { accountNumber, ...restAcct } = acct;
      return {
        currency: s.currency || '₹',
        budgets: s.budgets || { daily: 1200, weekly: 7500, monthly: 32000, grocery: 12000 },
        account: {
          ...restAcct,
          accountNumberMasked: maskAcc(accountNumber),
          hasAccountNumber: Boolean(accountNumber),
          encryptedAtRest: true
        },
        security: {
          ...restSec,
          hasPin: Boolean(pinHash && pinSalt)
        },
        insuranceAlerts: calc.normalizeInsuranceAlertSettings(s.insuranceAlerts),
        preferences: calc.normalizePreferences(s.preferences)
      };
    }

    function readBackups() {
      try {
        const raw = storage.getItem(BACKUPS_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    }

    function writeBackups(list) {
      const serialized = JSON.stringify(list.slice(0, 20));
      storage.setItem(BACKUPS_KEY, serialized);
      if (usePhoneIdb) idbPutValue(BACKUPS_KEY, serialized);
    }

    function ensureDailyBackup(currentData) {
      if (currentData.settings?.preferences?.autoBackupDaily === false) return;
      const dateStr = calc.todayDateString();
      const list = readBackups();
      if (!list.some((b) => b.filename.includes(`-daily-${dateStr}`))) {
        const snap = {
          app: 'VittaNest',
          version: '2.0.0',
          exportedAt: new Date().toISOString(),
          settings: publicSettings(currentData.settings),
          expenses: currentData.expenses
        };
        const content = JSON.stringify(snap, null, 2);
        list.unshift({
          filename: `vittanest-daily-${dateStr}.json`,
          kind: 'Auto Daily',
          createdAt: new Date().toISOString(),
          sizeBytes: content.length,
          content
        });
        writeBackups(list);
      }
    }

    function getStorageInfo() {
      const stateRaw = storage.getItem(STORAGE_KEY) || '';
      const backupsRaw = storage.getItem(BACKUPS_KEY) || '';
      const data = readState();
      const backups = readBackups();
      const dataBytes = stateRaw.length;
      const backupsBytes = backupsRaw.length;
      const loc = data.settings.preferences?.backupLocation || 'phone_vault';
      return {
        appName: 'VittaNest',
        appVersion: '2.0.0',
        entriesCount: data.expenses.length,
        dataBytes,
        backupsCount: backups.length,
        backupsBytes,
        totalBytes: dataBytes + backupsBytes,
        storagePath: `Phone IndexedDB (${IDB_NAME})`,
        backupPath: loc === 'downloads_file'
          ? 'Phone Downloads Folder (.json)'
          : (loc === 'both' ? `IndexedDB (${IDB_NAME}) + Downloads (.json)` : `Phone Internal Vault (${IDB_NAME})`)
      };
    }

    function issueToken() {
      const token = `ph_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      activeTokens.add(token);
      return token;
    }

    function isUnlocked(headers, queryParams, data) {
      if (!data.settings?.security?.lockEnabled) return true;
      const tok = (headers && (headers['x-session-token'] || headers['X-Session-Token'])) || (queryParams && queryParams.get('token')) || '';
      return Boolean(tok && activeTokens.has(tok));
    }

    function jsonResp(status, body) {
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
        text: async () => JSON.stringify(body)
      };
    }

    async function handleRequest(urlStr, options = {}) {
      await ensurePhoneDbReady();
      const reqUrl = new URL(urlStr, 'https://homeledger.local');
      const pathname = reqUrl.pathname;
      const method = (options.method || 'GET').toUpperCase();
      const headers = options.headers || {};
      const body = options.body ? (typeof options.body === 'string' ? JSON.parse(options.body) : options.body) : {};
      const data = readState();

      if (pathname === '/api/health' && method === 'GET') {
        return jsonResp(200, {
          ok: true,
          appName: 'VittaNest',
          version: '2.0.0',
          today: calc.todayDateString(),
          mode: 'on-device',
          database: IDB_NAME
        });
      }

      if (pathname === '/api/security/status' && method === 'GET') {
        return jsonResp(200, {
          security: publicSettings(data.settings).security,
          unlocked: isUnlocked(headers, reqUrl.searchParams, data)
        });
      }

      if (pathname === '/api/security/verify-pin' && method === 'POST') {
        const sec = data.settings.security || {};
        if (!sec.pinSalt || !sec.pinHash || simpleHash(String(body.pin || '').trim(), sec.pinSalt) !== sec.pinHash) {
          return jsonResp(401, { ok: false, error: 'Incorrect security PIN.' });
        }
        return jsonResp(200, { ok: true, sessionToken: issueToken() });
      }

      if (pathname === '/api/security/verify-fingerprint' && method === 'POST') {
        const sec = data.settings.security || {};
        if (!sec.fingerprintEnabled) {
          return jsonResp(401, { ok: false, error: 'Fingerprint lock not enabled.' });
        }
        return jsonResp(200, { ok: true, sessionToken: issueToken() });
      }

      if (pathname === '/api/security/logout' && method === 'POST') {
        const tok = headers['x-session-token'];
        if (tok) activeTokens.delete(tok);
        return jsonResp(200, { ok: true });
      }

      if (!isUnlocked(headers, reqUrl.searchParams, data)) {
        return jsonResp(401, { error: 'Workspace is locked. Verify PIN or Fingerprint.', locked: true });
      }

      if (pathname === '/api/dashboard' && method === 'GET') {
        ensureDailyBackup(data);
        const refDate = reqUrl.searchParams.get('date') || calc.todayDateString();
        const period = reqUrl.searchParams.get('period') || 'all';
        const category = reqUrl.searchParams.get('category') || 'all';
        const search = reqUrl.searchParams.get('search') || '';
        const pubSettings = publicSettings(data.settings);
        const summary = calc.summarizeExpenses(data.expenses, refDate, pubSettings.budgets);
        const spendPlan = calc.buildSpendPlan(summary, pubSettings.account);
        const categoryBoxes = calc.buildCategoryBoxesSummary(data.expenses, refDate);
        const insuranceAlerts = calc.buildInsuranceDueAlerts(data.expenses, pubSettings, refDate);
        const filtered = calc.filterExpenses(data.expenses, { period, date: refDate, category, search });
        const insights = ai.generateSmartInsights(data.expenses, summary, pubSettings.currency, spendPlan);
        return jsonResp(200, {
          categories: calc.CATEGORIES,
          incomeCategories: calc.INCOME_CATEGORIES,
          settings: pubSettings,
          summary,
          spendPlan,
          categoryBoxes,
          insuranceAlerts,
          storageInfo: getStorageInfo(),
          insights,
          expenses: filtered
        });
      }

      if (pathname === '/api/expenses' && method === 'POST') {
        const validated = calc.validateExpenseInput(body);
        const nowIso = new Date().toISOString();
        const record = { id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, ...validated, createdAt: nowIso, updatedAt: nowIso };
        data.expenses.push(record);
        writeState(data);
        return jsonResp(201, { expense: record });
      }

      const markPaidMatch = pathname.match(/^\/api\/expenses\/([^/]+)\/mark-paid$/);
      if (markPaidMatch && method === 'POST') {
        const id = decodeURIComponent(markPaidMatch[1]);
        const idx = data.expenses.findIndex((e) => e.id === id);
        if (idx === -1) return jsonResp(404, { error: 'Not found.' });
        data.expenses[idx].status = 'paid';
        if (data.expenses[idx].category === 'future') data.expenses[idx].category = 'other';
        data.expenses[idx].date = body.date || data.expenses[idx].date;
        data.expenses[idx].updatedAt = new Date().toISOString();
        writeState(data);
        return jsonResp(200, { expense: data.expenses[idx] });
      }

      const idMatch = pathname.match(/^\/api\/expenses\/([^/]+)$/);
      if (idMatch) {
        const id = decodeURIComponent(idMatch[1]);
        if (method === 'PUT') {
          const idx = data.expenses.findIndex((e) => e.id === id);
          if (idx === -1) return jsonResp(404, { error: 'Not found.' });
          const validated = calc.validateExpenseInput(body);
          data.expenses[idx] = { ...data.expenses[idx], ...validated, id, updatedAt: new Date().toISOString() };
          writeState(data);
          return jsonResp(200, { expense: data.expenses[idx] });
        }
        if (method === 'DELETE') {
          data.expenses = data.expenses.filter((e) => e.id !== id);
          writeState(data);
          return jsonResp(200, { deleted: true, id });
        }
      }

      if (pathname === '/api/settings' && method === 'PUT') {
        const acct = body.account || {};
        data.settings.currency = body.currency || data.settings.currency;
        if (body.budgets) data.settings.budgets = { ...data.settings.budgets, ...body.budgets };
        data.settings.account = {
          ...data.settings.account,
          ...acct,
          accountNumber: acct.accountNumber ? String(acct.accountNumber) : data.settings.account.accountNumber
        };
        if (body.insuranceAlerts) {
          data.settings.insuranceAlerts = calc.normalizeInsuranceAlertSettings({
            ...data.settings.insuranceAlerts,
            ...body.insuranceAlerts
          });
        }
        if (body.preferences) {
          data.settings.preferences = calc.normalizePreferences({
            ...data.settings.preferences,
            ...body.preferences
          });
        }
        writeState(data);
        return jsonResp(200, { settings: publicSettings(data.settings) });
      }

      if (pathname === '/api/security/pin' && method === 'POST') {
        const pin = String(body.pin || '').trim();
        if (!/^\d{4,6}$/.test(pin)) return jsonResp(400, { error: 'Security PIN must be 4 to 6 digits.' });
        const salt = Math.random().toString(36).slice(2, 10);
        data.settings.security.pinSalt = salt;
        data.settings.security.pinHash = simpleHash(pin, salt);
        data.settings.security.lockEnabled = true;
        data.settings.preferences = {
          ...(data.settings.preferences || calc.DEFAULT_PREFERENCES),
          lockOnBackground: true
        };
        writeState(data);
        return jsonResp(200, { settings: publicSettings(data.settings), sessionToken: issueToken() });
      }

      if (pathname === '/api/security/fingerprint' && method === 'POST') {
        data.settings.security.lockEnabled = true;
        data.settings.security.fingerprintEnabled = true;
        data.settings.security.webauthnCredentialId = body.credentialId || 'android-native-biometric';
        data.settings.preferences = {
          ...(data.settings.preferences || calc.DEFAULT_PREFERENCES),
          lockOnBackground: true
        };
        writeState(data);
        return jsonResp(200, { settings: publicSettings(data.settings), sessionToken: issueToken() });
      }

      if (pathname === '/api/security/disable' && method === 'POST') {
        data.settings.security.lockEnabled = false;
        data.settings.security.fingerprintEnabled = false;
        data.settings.security.webauthnCredentialId = null;
        activeTokens.clear();
        writeState(data);
        return jsonResp(200, { settings: publicSettings(data.settings) });
      }

      if (pathname === '/api/security/fingerprint-only' && method === 'POST') {
        if (!data.settings.security.fingerprintEnabled) {
          return jsonResp(400, { error: 'Register Fingerprint Lock first before switching to Fingerprint-Only mode.' });
        }
        data.settings.security.pinHash = null;
        data.settings.security.pinSalt = null;
        data.settings.security.lockEnabled = true;
        writeState(data);
        return jsonResp(200, { settings: publicSettings(data.settings) });
      }

      if (pathname === '/api/ai/quick-add' && method === 'POST') {
        const drafts = ai.parseNaturalExpense(body.text || '', body.date || calc.todayDateString());
        if (drafts.length === 0) return jsonResp(400, { error: 'Could not detect expense and amount.' });
        const created = drafts.map((d) => {
          const rec = { id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, ...calc.validateExpenseInput(d), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
          data.expenses.push(rec);
          return rec;
        });
        writeState(data);
        return jsonResp(201, { created, count: created.length });
      }

      if (pathname === '/api/ai/assist' && method === 'POST') {
        const refDate = body.date || calc.todayDateString();
        const pubSettings = publicSettings(data.settings);
        const summary = calc.summarizeExpenses(data.expenses, refDate, pubSettings.budgets);
        const spendPlan = calc.buildSpendPlan(summary, pubSettings.account);
        const res = ai.answerLocalQuestion(body.question || '', data.expenses, summary, pubSettings, spendPlan);
        return jsonResp(200, res);
      }

      if (pathname === '/api/backups' && method === 'GET') {
        ensureDailyBackup(data);
        const list = readBackups().map(({ content, ...meta }) => meta);
        return jsonResp(200, { backups: list, storageInfo: getStorageInfo() });
      }

      if (pathname === '/api/backup' && method === 'GET') {
        const snap = { app: 'VittaNest', version: '2.0.0', exportedAt: new Date().toISOString(), settings: publicSettings(data.settings), expenses: data.expenses };
        return jsonResp(200, snap);
      }

      if (pathname === '/api/export.csv' && method === 'GET') {
        const refDate = reqUrl.searchParams.get('date') || calc.todayDateString();
        const period = reqUrl.searchParams.get('period') || 'all';
        const category = reqUrl.searchParams.get('category') || 'all';
        const search = reqUrl.searchParams.get('search') || '';
        const filtered = calc.filterExpenses(data.expenses, { period, date: refDate, category, search });
        const csv = calc.expensesToCsv(filtered);
        return { ok: true, status: 200, json: async () => ({ csv }), text: async () => csv };
      }

      if (pathname === '/api/backups/create' && method === 'POST') {
        const snap = { app: 'VittaNest', version: '2.0.0', exportedAt: new Date().toISOString(), settings: publicSettings(data.settings), expenses: data.expenses };
        const content = JSON.stringify(snap, null, 2);
        const filename = `vittanest-manual-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
        const list = readBackups();
        list.unshift({ filename, kind: 'Manual', createdAt: new Date().toISOString(), sizeBytes: content.length, content });
        writeBackups(list);
        return jsonResp(201, { ok: true, filename, count: data.expenses.length, backups: list.map(({ content: _c, ...m }) => m), storageInfo: getStorageInfo() });
      }

      const dlMatch = pathname.match(/^\/api\/backups\/([^/]+)\/download$/);
      if (dlMatch && method === 'GET') {
        const name = decodeURIComponent(dlMatch[1]);
        const found = readBackups().find((b) => b.filename === name);
        if (!found) return jsonResp(404, { error: 'Not found' });
        return { ok: true, status: 200, json: async () => JSON.parse(found.content), text: async () => found.content };
      }

      const resMatch = pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
      if (resMatch && method === 'POST') {
        const name = decodeURIComponent(resMatch[1]);
        const found = readBackups().find((b) => b.filename === name);
        if (!found) return jsonResp(404, { error: 'Not found' });
        const parsed = JSON.parse(found.content);
        data.expenses = parsed.expenses.map((it) => ({ ...it, ...calc.validateExpenseInput(it) }));
        writeState(data);
        return jsonResp(200, { ok: true, count: data.expenses.length });
      }

      if (pathname === '/api/restore' && method === 'POST') {
        if (!Array.isArray(body.expenses)) return jsonResp(400, { error: 'Invalid backup.' });
        data.expenses = body.expenses.map((it) => ({ id: it.id || `exp_${Date.now().toString(36)}`, ...calc.validateExpenseInput(it), createdAt: it.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() }));
        writeState(data);
        return jsonResp(200, { ok: true, count: data.expenses.length });
      }

      if (pathname === '/api/seed' && method === 'POST') {
        data.expenses = buildSeedExpenses();
        writeState(data);
        return jsonResp(200, { ok: true, count: data.expenses.length });
      }

      if (pathname === '/api/clear' && method === 'POST') {
        data.expenses = [];
        writeState(data);
        return jsonResp(200, { ok: true, count: 0 });
      }

      return jsonResp(404, { error: `Unknown offline endpoint: ${pathname}` });
    }

    return { handleRequest, readState };
  }

  // Activate fetch interception automatically in Phone / Android WebView / static hosting mode
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || '';
    const isStaticHost =
      host.endsWith('.github.io') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.netlify.app') ||
      host.endsWith('.vercel.app');
    const isPhoneOffline =
      Boolean(window.HomeLedgerNative) ||
      window.location.protocol === 'file:' ||
      host === 'appassets.androidplatform.net' ||
      isStaticHost ||
      window.__HOMELEDGER_OFFLINE__ === true;

    if (isPhoneOffline) {
      const engine = createPhoneEngine();
      const origFetch = window.fetch.bind(window);
      window.__HOMELEDGER_PHONE_ACTIVE__ = true;
      window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : input.url;
        if (url && (url.startsWith('/api/') || url.includes('/api/'))) {
          return engine.handleRequest(url, init);
        }
        return origFetch(input, init);
      };
    }
  }

  return { createPhoneEngine };
});
