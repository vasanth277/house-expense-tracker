'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const {
  CATEGORIES,
  INCOME_CATEGORIES,
  todayDateString,
  filterExpenses,
  summarizeExpenses,
  buildSpendPlan,
  buildCategoryBoxesSummary,
  buildInsuranceDueAlerts,
  expensesToCsv
} = require('./lib/calculator');
const { ExpenseStore } = require('./lib/storage');
const {
  parseNaturalExpense,
  generateSmartInsights,
  assistWithExpenses
} = require('./lib/aiEngine');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readRequestBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

function createAppServer(options = {}) {
  const dataDir = options.dataDir || process.env.DATA_DIR || path.join(__dirname, 'data');
  const dataFile = options.dataFile || path.join(dataDir, 'expenses.json');
  const publicDir = options.publicDir || path.join(__dirname, 'public');
  const store = new ExpenseStore(dataFile);
  store.ensureDailyBackup();
  const activeTokens = new Set();

  function issueSessionToken() {
    const token = crypto.randomBytes(24).toString('hex');
    activeTokens.add(token);
    return token;
  }

  function isAuthorized(req) {
    const settings = store.getSettings();
    if (!settings.security.lockEnabled) {
      return true;
    }
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const token = req.headers['x-session-token'] || reqUrl.searchParams.get('token') || '';
    return Boolean(token && activeTokens.has(token));
  }

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = reqUrl.pathname;
      const method = req.method.toUpperCase();

      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          appName: 'VittaNest',
          version: '2.0.0',
          today: todayDateString(),
          aiProvider: process.env.GEMINI_API_KEY ? 'gemini-api+local' : 'local-smart-ai'
        });
      }

      if (pathname === '/api/security/status' && method === 'GET') {
        const sec = store.getSettings().security;
        return sendJson(res, 200, {
          security: sec,
          unlocked: !sec.lockEnabled || isAuthorized(req)
        });
      }

      if (pathname === '/api/security/verify-pin' && method === 'POST') {
        const body = await readRequestBody(req);
        const valid = store.verifySecurityPin(body.pin);
        if (!valid) {
          return sendJson(res, 401, { ok: false, error: 'Incorrect security PIN.' });
        }
        return sendJson(res, 200, { ok: true, sessionToken: issueSessionToken() });
      }

      if (pathname === '/api/security/verify-fingerprint' && method === 'POST') {
        const body = await readRequestBody(req);
        const sec = store.getSettings().security;
        if (!sec.fingerprintEnabled || !sec.webauthnCredentialId || body.credentialId !== sec.webauthnCredentialId) {
          return sendJson(res, 401, { ok: false, error: 'Fingerprint verification failed.' });
        }
        return sendJson(res, 200, { ok: true, sessionToken: issueSessionToken() });
      }

      if (pathname === '/api/security/logout' && method === 'POST') {
        const token = req.headers['x-session-token'];
        if (token) activeTokens.delete(token);
        return sendJson(res, 200, { ok: true });
      }

      // Enforce lock session for all protected API endpoints
      if (pathname.startsWith('/api/') && !isAuthorized(req)) {
        return sendJson(res, 401, { error: 'Workspace is locked. Verify PIN or Fingerprint.', locked: true });
      }

      if (pathname === '/api/dashboard' && method === 'GET') {
        const refDate = reqUrl.searchParams.get('date') || todayDateString();
        const period = reqUrl.searchParams.get('period') || 'all';
        const category = reqUrl.searchParams.get('category') || 'all';
        const search = reqUrl.searchParams.get('search') || '';

        const { expenses, settings } = store.getAll();
        const summary = summarizeExpenses(expenses, refDate, settings.budgets);
        const spendPlan = buildSpendPlan(summary, settings.account);
        const categoryBoxes = buildCategoryBoxesSummary(expenses, refDate);
        const insuranceAlerts = buildInsuranceDueAlerts(expenses, settings, refDate);
        const filtered = filterExpenses(expenses, { period, date: refDate, category, search });
        const insights = generateSmartInsights(expenses, summary, settings.currency, spendPlan);

        return sendJson(res, 200, {
          categories: CATEGORIES,
          incomeCategories: INCOME_CATEGORIES,
          settings,
          summary,
          spendPlan,
          categoryBoxes,
          insuranceAlerts,
          storageInfo: store.getStorageInfo(),
          insights,
          expenses: filtered
        });
      }

      if (pathname === '/api/expenses' && method === 'GET') {
        const refDate = reqUrl.searchParams.get('date') || todayDateString();
        const period = reqUrl.searchParams.get('period') || 'all';
        const category = reqUrl.searchParams.get('category') || 'all';
        const search = reqUrl.searchParams.get('search') || '';
        const filtered = filterExpenses(store.getExpenses(), { period, date: refDate, category, search });
        return sendJson(res, 200, { expenses: filtered });
      }

      if (pathname === '/api/expenses' && method === 'POST') {
        const body = await readRequestBody(req);
        const created = store.addExpense(body);
        return sendJson(res, 201, { expense: created });
      }

      const markPaidMatch = pathname.match(/^\/api\/expenses\/([^/]+)\/mark-paid$/);
      if (markPaidMatch && method === 'POST') {
        const id = decodeURIComponent(markPaidMatch[1]);
        const body = await readRequestBody(req);
        const updated = store.markExpensePaid(id, body.date || todayDateString());
        if (!updated) {
          return sendJson(res, 404, { error: 'Expense not found.' });
        }
        return sendJson(res, 200, { expense: updated });
      }

      const expenseIdMatch = pathname.match(/^\/api\/expenses\/([^/]+)$/);
      if (expenseIdMatch) {
        const id = decodeURIComponent(expenseIdMatch[1]);
        if (method === 'PUT') {
          const body = await readRequestBody(req);
          const updated = store.updateExpense(id, body);
          if (!updated) {
            return sendJson(res, 404, { error: 'Expense not found.' });
          }
          return sendJson(res, 200, { expense: updated });
        }
        if (method === 'DELETE') {
          const removed = store.deleteExpense(id);
          if (!removed) {
            return sendJson(res, 404, { error: 'Expense not found.' });
          }
          return sendJson(res, 200, { deleted: true, id });
        }
      }

      if (pathname === '/api/ai/parse' && method === 'POST') {
        const body = await readRequestBody(req);
        const refDate = body.date || todayDateString();
        const drafts = parseNaturalExpense(body.text || '', refDate);
        return sendJson(res, 200, { drafts });
      }

      if (pathname === '/api/ai/quick-add' && method === 'POST') {
        const body = await readRequestBody(req);
        const refDate = body.date || todayDateString();
        const drafts = parseNaturalExpense(body.text || '', refDate);
        if (drafts.length === 0) {
          return sendJson(res, 400, { error: 'Could not detect an expense and amount. Try e.g. "current bill 1500" or "tea 20 and auto 40".' });
        }
        const created = drafts.map((draft) => store.addExpense(draft));
        return sendJson(res, 201, { created, count: created.length });
      }

      if (pathname === '/api/ai/assist' && method === 'POST') {
        const body = await readRequestBody(req);
        const refDate = body.date || todayDateString();
        const { expenses, settings } = store.getAll();
        const summary = summarizeExpenses(expenses, refDate, settings.budgets);
        const spendPlan = buildSpendPlan(summary, settings.account);
        const result = await assistWithExpenses(body.question || '', expenses, summary, settings, spendPlan);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/settings' && method === 'GET') {
        return sendJson(res, 200, { settings: store.getSettings() });
      }

      if (pathname === '/api/settings' && method === 'PUT') {
        const body = await readRequestBody(req);
        const updated = store.updateSettings(body);
        return sendJson(res, 200, { settings: updated });
      }

      if (pathname === '/api/security/pin' && method === 'POST') {
        const body = await readRequestBody(req);
        const updated = store.setSecurityPin(body.pin);
        return sendJson(res, 200, { settings: updated, sessionToken: issueSessionToken() });
      }

      if (pathname === '/api/security/fingerprint' && method === 'POST') {
        const body = await readRequestBody(req);
        const credentialId = String(body.credentialId || '').trim();
        if (!credentialId) {
          return sendJson(res, 400, { error: 'Credential ID is required.' });
        }
        const updated = store.updateSettings({
          security: {
            lockEnabled: true,
            fingerprintEnabled: true,
            webauthnCredentialId: credentialId.slice(0, 512)
          },
          preferences: {
            lockOnBackground: true
          }
        });
        return sendJson(res, 200, { settings: updated, sessionToken: issueSessionToken() });
      }

      if (pathname === '/api/security/disable' && method === 'POST') {
        const updated = store.disableSecurityLock();
        activeTokens.clear();
        return sendJson(res, 200, { settings: updated });
      }

      if (pathname === '/api/security/fingerprint-only' && method === 'POST') {
        const updated = store.clearPinKeepFingerprint();
        return sendJson(res, 200, { settings: updated });
      }

      if (pathname === '/api/export.csv' && method === 'GET') {
        const refDate = reqUrl.searchParams.get('date') || todayDateString();
        const period = reqUrl.searchParams.get('period') || 'all';
        const category = reqUrl.searchParams.get('category') || 'all';
        const search = reqUrl.searchParams.get('search') || '';
        const filtered = filterExpenses(store.getExpenses(), { period, date: refDate, category, search });
        const csv = expensesToCsv(filtered);

        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="house-expenses-${period}-${refDate}.csv"`,
          'Cache-Control': 'no-store'
        });
        res.end(csv);
        return;
      }

      if (pathname === '/api/seed' && method === 'POST') {
        const data = store.seedSampleData();
        return sendJson(res, 200, { ok: true, count: data.expenses.length });
      }

      if (pathname === '/api/clear' && method === 'POST') {
        store.clearExpenses();
        return sendJson(res, 200, { ok: true, count: 0 });
      }

      if (pathname === '/api/backups' && method === 'GET') {
        store.ensureDailyBackup();
        return sendJson(res, 200, { backups: store.listBackups(), storageInfo: store.getStorageInfo() });
      }

      if (pathname === '/api/backups/create' && method === 'POST') {
        const { filename, snapshot } = store.createBackupSnapshot('manual');
        return sendJson(res, 201, {
          ok: true,
          filename,
          count: snapshot.expenses.length,
          backups: store.listBackups(),
          storageInfo: store.getStorageInfo()
        });
      }

      const backupDownloadMatch = pathname.match(/^\/api\/backups\/([^/]+)\/download$/);
      if (backupDownloadMatch && method === 'GET') {
        const filename = decodeURIComponent(backupDownloadMatch[1]);
        const target = store.getBackupFilePath(filename);
        if (!target) {
          return sendJson(res, 404, { error: 'Backup file not found.' });
        }
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${path.basename(target)}"`,
          'Cache-Control': 'no-store'
        });
        fs.createReadStream(target).pipe(res);
        return;
      }

      const backupRestoreMatch = pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
      if (backupRestoreMatch && method === 'POST') {
        const filename = decodeURIComponent(backupRestoreMatch[1]);
        const restored = store.restoreFromBackupFile(filename);
        if (!restored) {
          return sendJson(res, 404, { error: 'Backup file not found.' });
        }
        return sendJson(res, 200, { ok: true, count: restored.expenses.length });
      }

      if (pathname === '/api/backup' && method === 'GET') {
        const { snapshot } = store.createBackupSnapshot();
        const dateTag = todayDateString();
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="homeledger-backup-${dateTag}.json"`,
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify(snapshot, null, 2));
        return;
      }

      if (pathname === '/api/restore' && method === 'POST') {
        const body = await readRequestBody(req, 5 * 1024 * 1024);
        const restored = store.restoreFromBackup(body);
        return sendJson(res, 200, { ok: true, count: restored.expenses.length });
      }

      // Serve shared UMD engine files for browser / phone offline mode
      if (method === 'GET' && (pathname === '/vendor/calculator.js' || pathname === '/vendor/aiEngine.js')) {
        const fileName = path.basename(pathname);
        const libPath = path.join(__dirname, 'lib', fileName);
        if (fs.existsSync(libPath)) {
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          fs.createReadStream(libPath).pipe(res);
          return;
        }
      }

      // Static file serving
      if (method === 'GET') {
        const safeRelPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const resolved = path.resolve(publicDir, safeRelPath);
        if (!resolved.startsWith(path.resolve(publicDir))) {
          res.writeHead(403, SECURITY_HEADERS);
          res.end('Forbidden');
          return;
        }
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          const ext = path.extname(resolved).toLowerCase();
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store'
          });
          fs.createReadStream(resolved).pipe(res);
          return;
        }
      }

      return sendJson(res, 404, { error: 'Not found.' });
    } catch (err) {
      const status = err.message && /Invalid|required|Unsupported|must be|too large|Could not detect/i.test(err.message) ? 400 : 500;
      return sendJson(res, status, { error: err.message || 'Internal server error.' });
    }
  });

  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3456;
  const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`House Expense & Grocery Calculator running at http://${host}:${port}`);
  });
}

module.exports = { createAppServer };
