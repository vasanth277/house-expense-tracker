(function () {
  'use strict';

  const state = {
    referenceDate: formatLocalDate(new Date()),
    period: 'weekly',
    workspace: 'overview',
    categoryFilter: 'all',
    search: '',
    sort: 'date-desc',
    categories: [],
    incomeCategories: [],
    settings: {
      currency: '₹',
      budgets: { daily: 1200, weekly: 7500, monthly: 32000, grocery: 12000 },
      account: { accountName: 'Primary Household Bank', openingBalance: 25000, cashInHand: 2500, emergencyReservePercent: 20 },
      security: { lockEnabled: false, fingerprintEnabled: false, webauthnCredentialId: null, hasPin: false }
    },
    summary: null,
    spendPlan: null,
    categoryBoxes: null,
    insuranceAlerts: null,
    storageInfo: null,
    notifiedInsuranceIds: new Set(),
    insights: [],
    expenses: [],
    expandedRows: new Set(),
    chatInFlight: false,
    deferredInstallPrompt: null,
    fingerprintAuthInFlight: false,
    suppressBackgroundLock: false,
    privacyMasked: null,
    selectedThemeDraft: null,
    clearArmedUntil: 0,
    idleTimer: null,
    initialPeriodApplied: false
  };

  function getSessionToken() {
    return sessionStorage.getItem('hl-session-token') || '';
  }

  function setSessionToken(token) {
    if (token) {
      sessionStorage.setItem('hl-session-token', token);
    } else {
      sessionStorage.removeItem('hl-session-token');
    }
  }

  function formatLocalDate(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftDate(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return dt.toISOString().slice(0, 10);
  }

  function shiftMonth(dateStr, deltaMonths) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const targetMonth = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
    const maxDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
    const safeDay = Math.min(d, maxDay);
    return new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), safeDay)).toISOString().slice(0, 10);
  }

  function formatDisplayDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function formatMonthName(year, month) {
    const dt = new Date(Date.UTC(year, month - 1, 1));
    return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  function formatMoney(amount, bypassPrivacy = false) {
    const cur = state.settings.currency || '₹';
    const isMasked = state.privacyMasked !== null
      ? state.privacyMasked
      : Boolean(state.settings.preferences?.hideBalances);
    if (isMasked && !bypassPrivacy) {
      return `${cur}••••`;
    }
    const num = Number(amount) || 0;
    const sign = num < 0 ? '-' : '';
    return `${sign}${cur}${Math.abs(num).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function applyPreferencesToUi() {
    const prefs = state.settings.preferences || {};
    const activeTheme = state.selectedThemeDraft || prefs.themePreset || 'indigo';
    document.body.dataset.theme = activeTheme;
    document.body.classList.toggle('compact-mode', Boolean(prefs.compactMode));

    const isMasked = state.privacyMasked !== null
      ? state.privacyMasked
      : Boolean(prefs.hideBalances);
    const privacyBtn = document.getElementById('togglePrivacyMaskBtn');
    if (privacyBtn) {
      privacyBtn.textContent = isMasked ? '👁️ Show Amounts' : '👁️ Hide Amounts';
    }
    resetAutoLockTimer();
  }

  function resetAutoLockTimer() {
    if (state.idleTimer) {
      clearTimeout(state.idleTimer);
      state.idleTimer = null;
    }
    const mins = Number(state.settings.preferences?.autoLockMinutes) || 0;
    const lockEnabled = Boolean(state.settings.security?.lockEnabled);
    if (lockEnabled && mins > 0 && getSessionToken()) {
      state.idleTimer = setTimeout(() => {
        lockWorkspaceNow();
      }, mins * 60 * 1000);
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function triggerBrowserDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleOfflineDownloadLink(e, href, defaultFilename, mimeType) {
    if (!window.__HOMELEDGER_PHONE_ACTIVE__) return;
    e.preventDefault();
    try {
      const token = getSessionToken();
      const res = await fetch(href, {
        headers: token ? { 'x-session-token': token } : {}
      });
      if (!res.ok) throw new Error('Download failed');
      const text = await res.text();
      triggerBrowserDownload(defaultFilename, text, mimeType);
      showToast(`Downloaded ${defaultFilename}`);
    } catch (err) {
      showToast(err.message || 'Download failed');
    }
  }

  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2800);
  }

  async function apiRequest(url, options = {}) {
    const token = getSessionToken();
    const extraHeaders = token ? { 'x-session-token': token } : {};
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
        ...(options.headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.locked) {
      setSessionToken('');
      state.settings.security = { ...(state.settings.security || {}), lockEnabled: true };
      syncSecurityUi();
      throw new Error(data.error || 'Workspace is locked.');
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function setActivePeriodTab(period) {
    state.period = period;
    const isIncomeFilter = state.incomeCategories.some((c) => c.id === state.categoryFilter);
    if (period === 'income' && state.categoryFilter !== 'all' && !isIncomeFilter) {
      state.categoryFilter = 'all';
    } else if (period !== 'income' && period !== 'all' && isIncomeFilter) {
      state.categoryFilter = 'all';
    }
    document.querySelectorAll('.tab[data-period]').forEach((t) => {
      const isActive = t.dataset.period === period;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
  }

  function applyWorkspaceNav(navKey) {
    if (navKey === 'settings') {
      openSettingsModal();
      return;
    }
    if (navKey === 'backup') {
      openBackupModal();
      return;
    }
    if (navKey === 'ai') {
      openAiChatbot();
      return;
    }

    state.workspace = navKey;
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === navKey);
    });

    const banner = document.getElementById('workspaceBanner');
    const bannerText = document.getElementById('workspaceBannerText');

    if (navKey === 'overview') {
      banner.classList.add('hidden');
      state.categoryFilter = 'all';
      state.search = '';
      const searchEl = document.getElementById('searchInput');
      if (searchEl) searchEl.value = '';
      setActivePeriodTab('weekly');
      loadDashboard().then(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    } else if (navKey === 'household') {
      setActivePeriodTab('monthly');
      state.categoryFilter = 'group:household';
      bannerText.textContent = 'Household Expenses Workspace — Groceries, Electricity, House Rent & Daily/Small';
      banner.classList.remove('hidden');
      loadDashboard().then(() => {
        document.getElementById('boxHousehold').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (navKey === 'travel') {
      setActivePeriodTab('monthly');
      state.categoryFilter = 'travel';
      bannerText.textContent = 'Travel Expenses Workspace — Separate Fuel, Metro, Bus, Cab & Trips';
      banner.classList.remove('hidden');
      loadDashboard().then(() => {
        document.getElementById('boxTravel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (navKey === 'insurances') {
      setActivePeriodTab('monthly');
      state.categoryFilter = 'group:insurance';
      bannerText.textContent = 'Insurances Workspace — Health, Life/Term, Vehicle & Home policies kept separate';
      banner.classList.remove('hidden');
      loadDashboard().then(() => {
        document.getElementById('boxInsurances').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (navKey === 'shopping') {
      setActivePeriodTab('monthly');
      state.categoryFilter = 'shopping';
      bannerText.textContent = 'Shopping Expenses Workspace — Separate Personal, Apparel & Home Orders';
      banner.classList.remove('hidden');
      loadDashboard().then(() => {
        document.getElementById('boxShopping').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (navKey === 'account') {
      banner.classList.add('hidden');
      document.getElementById('spendPlanSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (navKey === 'income') {
      setActivePeriodTab('income');
      state.categoryFilter = 'all';
      bannerText.textContent = 'Salary & Income Workspace — Showing all Monthly Salary, Freelance, Bonus & Refund entries';
      banner.classList.remove('hidden');
      loadDashboard().then(() => {
        document.getElementById('ledgerSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (navKey === 'future') {
      setActivePeriodTab('future');
      state.categoryFilter = 'all';
      bannerText.textContent = 'Future Planned Workspace — Upcoming bills, insurance renewals & trips';
      banner.classList.remove('hidden');
      loadDashboard().then(() => {
        document.getElementById('ledgerSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (navKey === 'reports') {
      setActivePeriodTab('monthly');
      state.categoryFilter = 'all';
      banner.classList.add('hidden');
      loadDashboard().then(() => {
        document.getElementById('analyticsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  async function loadDashboard() {
    const params = new URLSearchParams({
      date: state.referenceDate,
      period: state.period,
      category: state.categoryFilter,
      search: state.search
    });

    const data = await apiRequest(`/api/dashboard?${params.toString()}`);
    state.categories = data.categories || [];
    state.incomeCategories = data.incomeCategories || [];
    state.settings = data.settings;
    state.summary = data.summary;
    state.spendPlan = data.spendPlan || null;
    state.categoryBoxes = data.categoryBoxes || null;
    state.insuranceAlerts = data.insuranceAlerts || null;
    state.storageInfo = data.storageInfo || null;
    state.insights = data.insights || [];
    state.expenses = sortExpenses(data.expenses);

    if (!state.initialPeriodApplied && state.settings.preferences?.defaultPeriod) {
      state.initialPeriodApplied = true;
      const prefPeriod = state.settings.preferences.defaultPeriod;
      if (['daily', 'weekly', 'monthly'].includes(prefPeriod) && state.period !== prefPeriod) {
        setActivePeriodTab(prefPeriod);
        return loadDashboard();
      }
    }

    const prefLang = state.settings.preferences?.language;
    if (prefLang && window.HomeLedgerI18n && window.HomeLedgerI18n.getLanguage() !== prefLang) {
      window.HomeLedgerI18n.setLanguage(prefLang);
      ['languageSelect', 'mobileLanguageSelect', 'settingsLanguageSelect'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = prefLang;
      });
    }

    syncSecurityUi();
    applyPreferencesToUi();
    populateCategorySelects();
    renderAll();
    maybeFireAutoInsuranceNotification();
  }

  function sortExpenses(list) {
    const copy = [...list];
    if (state.sort === 'amount-desc') {
      copy.sort((a, b) => b.amount - a.amount);
    } else if (state.sort === 'amount-asc') {
      copy.sort((a, b) => a.amount - b.amount);
    } else if (state.period === 'future') {
      copy.sort((a, b) => a.date.localeCompare(b.date));
    } else {
      copy.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
    return copy;
  }

  function populateModalCategorySelect(txType, selectedCat) {
    const formEl = document.getElementById('categoryInput');
    const pool = txType === 'income' ? state.incomeCategories : state.categories;
    formEl.innerHTML = pool.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
    if (selectedCat && pool.some((c) => c.id === selectedCat)) {
      formEl.value = selectedCat;
    } else if (pool.length > 0) {
      formEl.value = pool[0].id;
    }
    document.getElementById('groceryBoxWrap').classList.toggle('hidden', txType === 'income');
  }

  function populateCategorySelects() {
    const filterEl = document.getElementById('categoryFilter');
    const quickEl = document.getElementById('quickCategorySelect');
    const upiCatEl = document.getElementById('upiCategorySelect');

    const prevFilter = state.categoryFilter;
    const allCats = [...state.categories, ...state.incomeCategories];
    filterEl.innerHTML =
      '<option value="all">All Categories</option>' +
      '<option value="group:household">All Household (Groceries, Electricity, Rent, Daily)</option>' +
      '<option value="group:insurance">All Insurances (Health, Life, Vehicle, Home)</option>' +
      '<option value="group:shopping">All Shopping (Online Orders + Store)</option>' +
      allCats.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
    filterEl.value = prevFilter;

    const prevQuickVal = quickEl.value || 'petty';
    quickEl.innerHTML = allCats.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
    quickEl.value = prevQuickVal;

    if (upiCatEl) {
      const prevUpiCat = upiCatEl.value || 'utilities';
      upiCatEl.innerHTML = state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
      upiCatEl.value = prevUpiCat;
    }
  }

  function updateProgress(fillEl, footEl, stats, budgetLabelPrefix) {
    const budget = stats.budget || 0;
    const pct = budget > 0 ? Math.min(stats.percentUsed, 100) : 0;
    fillEl.style.width = `${pct}%`;
    fillEl.classList.remove('is-warn', 'is-over');
    footEl.classList.remove('is-over');

    if (budget <= 0) {
      footEl.textContent = `${budgetLabelPrefix}: Not set`;
      return;
    }

    const alertPct = Number(state.settings.preferences?.budgetAlertPercent) || 80;
    if (stats.percentUsed > 100) {
      fillEl.classList.add('is-over');
      footEl.classList.add('is-over');
      footEl.textContent = `Over by ${formatMoney(Math.abs(stats.remaining))} (${stats.percentUsed}%)`;
    } else {
      if (stats.percentUsed >= alertPct) {
        fillEl.classList.add('is-warn');
      }
      footEl.textContent = `${formatMoney(stats.remaining)} left of ${formatMoney(budget)} (${stats.percentUsed}%)`;
    }
  }

  function renderKpis() {
    const s = state.summary;
    if (!s) return;

    document.querySelectorAll('.currency-symbol').forEach((el) => {
      el.textContent = state.settings.currency || '₹';
    });

    // Monthly Salary & Savings columns (inside Box 1)
    const inc = s.monthly.incomeTotal || 0;
    const allInc = s.income?.total || inc;
    const net = s.monthly.netBalance || 0;
    const sip = s.monthly.savingsTotal || 0;
    const savRate = s.monthly.savingsRatePercent || 0;
    document.getElementById('salaryTotalValue').textContent = formatMoney(inc);
    document.getElementById('salaryMeta').textContent = `All-time: ${formatMoney(allInc)}`;

    const savingsEl = document.getElementById('savingsTotalValue');
    savingsEl.textContent = formatMoney(net);
    savingsEl.style.color = net < 0 ? '#e11d48' : '#047857';
    document.getElementById('savingsMeta').textContent = `${savRate}% saved · SIP ${formatMoney(sip)}`;

    // Budget hints inside Box 1
    const fmtBudgetHint = (stats, label) => {
      if (!stats.budget || stats.budget <= 0) return `${label}: No limit`;
      if (stats.percentUsed > 100) return `Over by ${formatMoney(Math.abs(stats.remaining))}`;
      return `${formatMoney(stats.remaining)} left (${stats.percentUsed}%)`;
    };
    document.getElementById('dailyBudgetFoot').textContent = fmtBudgetHint(s.daily, 'Daily');
    document.getElementById('weeklyBudgetFoot').textContent = fmtBudgetHint(s.weekly, 'Weekly');
    document.getElementById('monthlyBudgetFoot').textContent = fmtBudgetHint(s.monthly, 'Monthly');

    // Future Planned (inside Box 6)
    const future = s.future || { total: 0, count: 0, next7DaysTotal: 0, next30DaysTotal: 0 };
    document.getElementById('futureCountLabel').textContent = `${future.count} planned`;
    document.getElementById('futureNext7Value').textContent = formatMoney(future.next7DaysTotal);
    document.getElementById('futureNext30Value').textContent = formatMoney(future.next30DaysTotal);
    document.getElementById('futureTotalValue').textContent = formatMoney(future.total);
  }

  function renderPeriodStrip() {
    const s = state.summary;
    if (!s) return;
    const strip = document.getElementById('periodSummaryStrip');
    const exportLink = document.getElementById('exportCsvLink');
    const backupLink = document.getElementById('backupDownloadLink');
    const token = getSessionToken();
    const params = new URLSearchParams({
      date: state.referenceDate,
      period: state.period,
      category: state.categoryFilter,
      search: state.search
    });
    if (token) params.set('token', token);
    exportLink.href = `/api/export.csv?${params.toString()}`;
    if (backupLink) {
      backupLink.href = token ? `/api/backup?token=${encodeURIComponent(token)}` : '/api/backup';
    }

    if (state.period === 'daily') {
      strip.textContent = `Daily view for ${formatDisplayDate(s.daily.date)} · Total ${formatMoney(s.daily.total)}`;
    } else if (state.period === 'weekly') {
      strip.textContent = `Weekly view (${formatDisplayDate(s.weekly.start)} – ${formatDisplayDate(s.weekly.end)}) · Total ${formatMoney(s.weekly.total)}`;
    } else if (state.period === 'monthly') {
      strip.textContent = `Monthly view for ${formatMonthName(s.monthly.year, s.monthly.month)} · Total ${formatMoney(s.monthly.total)}`;
    } else if (state.period === 'income') {
      strip.textContent = `Salary & Income · Monthly ${formatMoney(s.monthly.incomeTotal)} · All-time ${formatMoney(s.income.total)}`;
    } else if (state.period === 'future') {
      strip.textContent = `Future & planned expenses · ${s.future.count} upcoming · Total ${formatMoney(s.future.total)}`;
    } else {
      strip.textContent = `All entries · Income ${formatMoney(s.allTime.incomeTotal)} · Expenses ${formatMoney(s.allTime.total)}`;
    }
  }

  function renderChart() {
    const s = state.summary;
    if (!s) return;

    const container = document.getElementById('spendingChartContainer');
    const titleEl = document.getElementById('chartTitle');
    const subtitleEl = document.getElementById('chartSubtitle');

    let series = [];
    if (state.period === 'monthly' || state.period === 'all' || state.period === 'future' || state.period === 'income') {
      titleEl.textContent = `Weekly Breakdown — ${formatMonthName(s.monthly.year, s.monthly.month)}`;
      subtitleEl.textContent = 'Week-by-week house total vs. groceries';
      series = s.monthly.byWeek.map((w) => ({
        label: w.shortLabel,
        tooltip: `${w.label}: ${formatMoney(w.total)} (Groceries ${formatMoney(w.groceryTotal)})`,
        total: w.total,
        grocery: w.groceryTotal,
        highlight: state.referenceDate >= w.start && state.referenceDate <= w.end
      }));
    } else {
      titleEl.textContent = state.period === 'daily'
        ? `7-Day Context (Selected: ${formatDisplayDate(state.referenceDate)})`
        : 'Weekly Spending Trend (Mon – Sun)';
      subtitleEl.textContent = 'Daily total house spend vs. grocery spend';
      series = s.weekly.byDay.map((d) => ({
        label: d.label,
        tooltip: `${formatDisplayDate(d.date)}: ${formatMoney(d.total)} (Groceries ${formatMoney(d.groceryTotal)})`,
        total: d.total,
        grocery: d.groceryTotal,
        highlight: d.date === state.referenceDate
      }));
    }

    const maxVal = Math.max(...series.map((d) => d.total), 10);
    const width = 560;
    const height = 220;
    const padLeft = 54;
    const padRight = 14;
    const padTop = 18;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const slotW = plotW / series.length;
    const barW = Math.min(24, slotW * 0.34);

    let svg = `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Spending bar chart">`;

    for (let i = 0; i <= 3; i += 1) {
      const ratio = i / 3;
      const y = padTop + plotH - ratio * plotH;
      const val = Math.round(maxVal * ratio);
      svg += `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#e2e8e0" stroke-dasharray="3 3" />`;
      svg += `<text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#667770">${escapeHtml(state.settings.currency + val.toLocaleString())}</text>`;
    }

    series.forEach((item, idx) => {
      const cx = padLeft + slotW * idx + slotW / 2;
      const totalH = (item.total / maxVal) * plotH;
      const grocH = (item.grocery / maxVal) * plotH;
      const yTotal = padTop + plotH - totalH;
      const yGroc = padTop + plotH - grocH;

      if (item.highlight) {
        svg += `<rect x="${cx - slotW * 0.42}" y="${padTop}" width="${slotW * 0.84}" height="${plotH}" rx="8" fill="#eef4f0" />`;
      }

      svg += `<rect x="${cx - barW - 2}" y="${yTotal}" width="${barW}" height="${Math.max(totalH, 2)}" rx="4" fill="#1b5e4d">
        <title>${escapeHtml(item.tooltip)}</title>
      </rect>`;

      svg += `<rect x="${cx + 2}" y="${yGroc}" width="${barW}" height="${Math.max(grocH, 2)}" rx="4" fill="#10b981">
        <title>${escapeHtml(item.tooltip)}</title>
      </rect>`;

      svg += `<text x="${cx}" y="${height - 10}" text-anchor="middle" font-size="12" font-weight="${item.highlight ? '700' : '500'}" fill="${item.highlight ? '#0c2b24' : '#556860'}">${escapeHtml(item.label)}</text>`;
    });

    svg += '</svg>';
    container.innerHTML = svg;
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  }

  function renderPieChart(activeCats, totalAmount) {
    const pieContainer = document.getElementById('categoryPieContainer');
    if (activeCats.length === 0 || totalAmount <= 0) {
      pieContainer.innerHTML = `
        <svg class="pie-svg" viewBox="0 0 200 200" role="img" aria-label="Empty category pie chart">
          <circle cx="100" cy="100" r="78" fill="#edf2ef" />
          <circle cx="100" cy="100" r="46" fill="#ffffff" />
          <text x="100" y="104" text-anchor="middle" font-size="12" fill="#667770">No data</text>
        </svg>
      `;
      return;
    }

    const cx = 100;
    const cy = 100;
    const r = 82;
    let currentAngle = 0;
    let slicesSvg = '';

    if (activeCats.length === 1) {
      const only = activeCats[0];
      slicesSvg = `<circle class="pie-slice" cx="${cx}" cy="${cy}" r="${r}" fill="${only.color}">
        <title>${escapeHtml(only.label)}: ${escapeHtml(formatMoney(only.total))} (100%)</title>
      </circle>`;
    } else {
      for (const cat of activeCats) {
        const sweep = (cat.total / totalAmount) * 360;
        const startAngle = currentAngle;
        const endAngle = currentAngle + sweep;
        currentAngle = endAngle;

        if (sweep < 0.2) continue;
        const startPt = polarToCartesian(cx, cy, r, startAngle);
        const endPt = polarToCartesian(cx, cy, r, endAngle);
        const largeArc = sweep > 180 ? 1 : 0;

        const d = [
          `M ${cx} ${cy}`,
          `L ${startPt.x.toFixed(2)} ${startPt.y.toFixed(2)}`,
          `A ${r} ${r} 0 ${largeArc} 1 ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`,
          'Z'
        ].join(' ');

        slicesSvg += `<path class="pie-slice" d="${d}" fill="${cat.color}" stroke="#ffffff" stroke-width="1.5">
          <title>${escapeHtml(cat.label)}: ${escapeHtml(formatMoney(cat.total))} (${cat.percent}%)</title>
        </path>`;
      }
    }

    pieContainer.innerHTML = `
      <svg class="pie-svg" viewBox="0 0 200 200" role="img" aria-label="Category pie chart">
        ${slicesSvg}
        <circle cx="100" cy="100" r="46" fill="#ffffff" />
        <text x="100" y="94" text-anchor="middle" font-size="10.5" font-weight="600" fill="#667770">TOTAL</text>
        <text x="100" y="112" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0c2b24">${escapeHtml(formatMoney(totalAmount))}</text>
      </svg>
    `;
  }

  function renderCategoryBreakdown() {
    const s = state.summary;
    if (!s) return;

    let bucket;
    if (state.period === 'daily') bucket = s.daily;
    else if (state.period === 'weekly') bucket = s.weekly;
    else if (state.period === 'monthly') bucket = s.monthly;
    else if (state.period === 'income') bucket = { total: s.income.monthlyTotal, byCategory: s.income.byCategory };
    else if (state.period === 'future') bucket = s.future;
    else bucket = s.allTime;

    const subtitleMap = {
      daily: `Share for ${formatDisplayDate(s.daily.date)}`,
      weekly: `Share for ${formatDisplayDate(s.weekly.start)} – ${formatDisplayDate(s.weekly.end)}`,
      monthly: `Share for ${formatMonthName(s.monthly.year, s.monthly.month)}`,
      income: `Monthly salary & income sources`,
      future: 'Share across future planned expenses',
      all: 'All-time paid category share'
    };
    document.getElementById('categorySubtitle').textContent = subtitleMap[state.period] || '';

    const activeCats = (bucket.byCategory || []).filter((c) => c.total > 0);
    renderPieChart(activeCats, bucket.total || 0);

    const container = document.getElementById('categoryBreakdownList');
    if (activeCats.length === 0) {
      container.innerHTML = '<p class="panel-subtitle">No entries recorded in this period yet.</p>';
      return;
    }

    container.innerHTML = activeCats.map((cat) => `
      <div class="cat-row">
        <div class="cat-row-top">
          <span class="cat-name-wrap">
            <i class="cat-dot" style="background:${cat.color}"></i>
            ${escapeHtml(cat.label)}
          </span>
          <span class="cat-amount">
            ${formatMoney(cat.total)} <span>(${cat.percent}%)</span>
          </span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width:${cat.percent}%; background:${cat.color}"></div>
        </div>
      </div>
    `).join('');
  }

  function renderAiInsights() {
    const container = document.getElementById('aiInsightsContainer');
    if (!state.insights || state.insights.length === 0) {
      container.innerHTML = '<p class="panel-subtitle">Add a few entries to unlock AI insights.</p>';
      return;
    }

    container.innerHTML = state.insights.map((ins) => `
      <div class="insight-card insight-${escapeHtml(ins.type || 'info')}">
        <div class="insight-title">${escapeHtml(ins.title)}</div>
        <div class="insight-detail">${escapeHtml(ins.detail)}</div>
      </div>
    `).join('');
  }

  function getCategoryInfo(categoryId) {
    const allCats = [...state.categories, ...state.incomeCategories];
    return allCats.find((c) => c.id === categoryId) || { id: categoryId, label: categoryId, color: '#64748b' };
  }

  function renderLedger() {
    const tbody = document.getElementById('expenseTableBody');
    const emptyState = document.getElementById('emptyState');
    const countLabel = document.getElementById('ledgerCountLabel');

    const totalExp = state.expenses
      .filter((e) => e.type !== 'income')
      .reduce((acc, e) => acc + e.amount, 0);
    const totalInc = state.expenses
      .filter((e) => e.type === 'income')
      .reduce((acc, e) => acc + e.amount, 0);

    if (totalInc > 0 && totalExp > 0) {
      countLabel.textContent = `${state.expenses.length} entries · Income +${formatMoney(totalInc)} · Expenses ${formatMoney(totalExp)}`;
    } else if (totalInc > 0) {
      countLabel.textContent = `${state.expenses.length} entries · Total Income +${formatMoney(totalInc)}`;
    } else {
      countLabel.textContent = `${state.expenses.length} ${state.expenses.length === 1 ? 'entry' : 'entries'} · Total ${formatMoney(totalExp)}`;
    }

    if (state.expenses.length === 0) {
      tbody.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');
    tbody.innerHTML = state.expenses.map((exp) => {
      const cat = getCategoryInfo(exp.category);
      const hasItems = Array.isArray(exp.items) && exp.items.length > 0;
      const isExpanded = state.expandedRows.has(exp.id);
      const isPlanned = exp.status === 'planned';
      const isIncome = exp.type === 'income';

      const itemsHtml = hasItems
        ? `
          <div>
            <button type="button" class="items-toggle-btn" data-action="toggle-items" data-id="${escapeHtml(exp.id)}">
              ${isExpanded ? 'Hide' : 'View'} ${exp.items.length} ${exp.category === 'online_shopping' || exp.category === 'shopping' ? 'purchased' : ''} ${exp.items.length === 1 ? 'item' : 'items'}
            </button>
            ${isExpanded ? `
              <div class="items-breakdown">
                ${exp.items.map((it) => `
                  <div class="items-breakdown-row">
                    <span>${escapeHtml(it.name)} (${it.qty} ${escapeHtml(it.unit)} &times; ${formatMoney(it.unitPrice)})</span>
                    <strong>${formatMoney(it.lineTotal)}</strong>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `
        : '';

      const storeHtml = exp.storeName ? `<span class="cycle-pill">${escapeHtml(exp.storeName)}</span>` : '';

      const cycleHtml = exp.frequency && exp.frequency !== 'one-time'
        ? `<span class="cycle-pill">${escapeHtml(exp.frequency)}</span>`
        : '';

      const statusHtml = isIncome
        ? `<span class="income-pill">Income</span>`
        : (isPlanned ? `<span class="status-planned-pill">Planned / Future</span>` : '');

      const isTaxDeductible = Boolean(state.settings.preferences?.taxTaggingEnabled) &&
        !isIncome && (exp.category.startsWith('insurance') || exp.category === 'health');
      const taxHtml = isTaxDeductible ? '<span class="tax-pill">Tax / Claim</span>' : '';

      return `
        <tr>
          <td>${escapeHtml(exp.date)}</td>
          <td>
            <div class="exp-title">${escapeHtml(exp.title)}${taxHtml}</div>
            ${exp.notes ? `<div class="exp-notes">${escapeHtml(exp.notes)}</div>` : ''}
            ${itemsHtml}
          </td>
          <td>
            <span class="cat-badge">
              <i class="cat-dot" style="background:${cat.color}"></i>
              ${escapeHtml(cat.label)}
            </span>
          </td>
          <td>
            <div>${escapeHtml(exp.paymentMethod || 'UPI / Bank')}</div>
            <div>${storeHtml}${cycleHtml}${statusHtml}</div>
          </td>
          <td class="text-right amount-cell ${isIncome ? 'income-amount' : ''}">
            ${isIncome ? '+' : ''}${formatMoney(exp.amount)}
          </td>
          <td class="text-right">
            <div class="row-actions">
              ${isPlanned && !isIncome ? `<button type="button" class="btn btn-upi btn-sm" data-action="pay-upi" data-id="${escapeHtml(exp.id)}">Pay UPI</button>` : ''}
              ${isPlanned && !isIncome ? `<button type="button" class="btn btn-secondary btn-sm" data-action="mark-paid" data-id="${escapeHtml(exp.id)}">Mark Paid</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(exp.id)}">Edit</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="duplicate" data-id="${escapeHtml(exp.id)}">Copy</button>
              <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(exp.id)}">Del</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderSpendPlan() {
    const sp = state.spendPlan;
    if (!sp) return;

    document.getElementById('spendPlanSubtitle').textContent =
      `${sp.accountName} · Opening ${formatMoney(sp.openingBalance)} + Net Cash Flow`;
    document.getElementById('acctHolderDisplay').textContent = sp.accountHolderName || 'Not set';
    document.getElementById('acctBankDisplay').textContent = sp.bankName || 'Not set';
    document.getElementById('acctNumDisplay').textContent = sp.accountNumberMasked || 'Not set';
    document.getElementById('acctIfscDisplay').textContent = sp.ifscCode || 'Not set';
    document.getElementById('acctUpiDisplay').textContent = sp.upiId || 'Not set';

    document.getElementById('spTotalAvailable').textContent = formatMoney(sp.totalAvailable);
    document.getElementById('spBankCashSplit').textContent =
      `Bank ${formatMoney(sp.bankBalance)} + Cash ${formatMoney(sp.cashInHand)}`;
    document.getElementById('spFutureReserved').textContent = formatMoney(sp.futureReserved);
    document.getElementById('spEmergencyLabel').textContent =
      `Emergency Buffer (${sp.emergencyReservePercent}%)`;
    document.getElementById('spEmergencyReserve').textContent = formatMoney(sp.emergencyReserve);
    document.getElementById('spSafeToSpend').textContent = formatMoney(sp.safeToSpend);
    document.getElementById('spDailyWeeklyAllow').textContent =
      `Safe: ${formatMoney(sp.safeDailySpend)}/day · ${formatMoney(sp.safeWeeklySpend)}/week`;
    document.getElementById('spDaysLeftNote').textContent =
      `Plan across ${sp.daysLeftInMonth} remaining day(s) this month`;

    const statusPill = document.getElementById('spendPlanStatusPill');
    statusPill.textContent = sp.headline;
    statusPill.className = `kpi-pill ${sp.status === 'deficit' ? 'is-over' : 'pill-emerald'}`;

    const listEl = document.getElementById('spendAllocList');
    listEl.innerHTML = sp.allocations.map((alloc) => `
      <div class="cat-row">
        <div class="cat-row-top">
          <span class="cat-name-wrap">
            <i class="cat-dot" style="background:${alloc.color}"></i>
            ${escapeHtml(alloc.label)}
          </span>
          <span class="cat-amount">
            ${formatMoney(alloc.amount)} <span>(${alloc.percent}%)</span>
          </span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width:${alloc.percent}%; background:${alloc.color}"></div>
        </div>
      </div>
    `).join('');
  }

  function renderCategoryBoxes() {
    const cb = state.categoryBoxes;
    if (!cb) return;

    document.getElementById('ovDailyTotal').textContent = formatMoney(cb.overall.daily);
    document.getElementById('ovWeeklyTotal').textContent = formatMoney(cb.overall.weekly);
    document.getElementById('ovMonthlyTotal').textContent = formatMoney(cb.overall.monthly);
    document.getElementById('ovAllTotal').textContent = formatMoney(cb.overall.total);

    // Household Hub
    document.getElementById('hhWeekly').textContent = formatMoney(cb.household.weekly);
    document.getElementById('hhMonthly').textContent = formatMoney(cb.household.monthly);
    document.getElementById('hhTotal').textContent = formatMoney(cb.household.total);

    document.getElementById('subGrocWeek').textContent = formatMoney(cb.household.groceries.weekly);
    document.getElementById('subGrocMonth').textContent = formatMoney(cb.household.groceries.monthly);
    document.getElementById('subGrocTotal').textContent = formatMoney(cb.household.groceries.total);

    document.getElementById('subElecWeek').textContent = formatMoney(cb.household.electricity.weekly);
    document.getElementById('subElecMonth').textContent = formatMoney(cb.household.electricity.monthly);
    document.getElementById('subElecTotal').textContent = formatMoney(cb.household.electricity.total);

    document.getElementById('subRentWeek').textContent = formatMoney(cb.household.rent.weekly);
    document.getElementById('subRentMonth').textContent = formatMoney(cb.household.rent.monthly);
    document.getElementById('subRentTotal').textContent = formatMoney(cb.household.rent.total);

    document.getElementById('subDailyWeek').textContent = formatMoney(cb.household.householdOther.weekly);
    document.getElementById('subDailyMonth').textContent = formatMoney(cb.household.householdOther.monthly);
    document.getElementById('subDailyTotal').textContent = formatMoney(cb.household.householdOther.total);

    // Travel Hub
    document.getElementById('trDaily').textContent = formatMoney(cb.travel.daily);
    document.getElementById('trWeekly').textContent = formatMoney(cb.travel.weekly);
    document.getElementById('trMonthly').textContent = formatMoney(cb.travel.monthly);
    document.getElementById('trTotal').textContent = formatMoney(cb.travel.total);
    document.getElementById('trCountNote').textContent = `${cb.travel.count} travel ${cb.travel.count === 1 ? 'entry' : 'entries'} recorded`;

    // Insurance Hub
    document.getElementById('insWeekly').textContent = formatMoney(cb.insurance.weekly);
    document.getElementById('insMonthly').textContent = formatMoney(cb.insurance.monthly);
    document.getElementById('insTotal').textContent = formatMoney(cb.insurance.total);

    document.getElementById('insHealthMonth').textContent = formatMoney(cb.insurance.types.health.monthly);
    document.getElementById('insHealthTotal').textContent = formatMoney(cb.insurance.types.health.total);

    document.getElementById('insLifeMonth').textContent = formatMoney(cb.insurance.types.life.monthly);
    document.getElementById('insLifeTotal').textContent = formatMoney(cb.insurance.types.life.total);

    document.getElementById('insVehMonth').textContent = formatMoney(cb.insurance.types.vehicle.monthly);
    document.getElementById('insVehTotal').textContent = formatMoney(cb.insurance.types.vehicle.total);

    document.getElementById('insHomeMonth').textContent = formatMoney(cb.insurance.types.home.monthly);
    document.getElementById('insHomeTotal').textContent = formatMoney(cb.insurance.types.home.total);

    // Shopping & Online Orders Hub
    document.getElementById('shDaily').textContent = formatMoney(cb.shopping.daily);
    document.getElementById('shWeekly').textContent = formatMoney(cb.shopping.weekly);
    document.getElementById('shMonthly').textContent = formatMoney(cb.shopping.monthly);
    document.getElementById('shTotal').textContent = formatMoney(cb.shopping.total);
    document.getElementById('shOnlineWeek').textContent = formatMoney(cb.shopping.online?.weekly || 0);
    document.getElementById('shOnlineMonth').textContent = formatMoney(cb.shopping.online?.monthly || 0);
    document.getElementById('shOnlineTotal').textContent = formatMoney(cb.shopping.online?.total || 0);
    document.getElementById('shStoreWeek').textContent = formatMoney(cb.shopping.store?.weekly || 0);
    document.getElementById('shStoreMonth').textContent = formatMoney(cb.shopping.store?.monthly || 0);
    document.getElementById('shStoreTotal').textContent = formatMoney(cb.shopping.store?.total || 0);
    const onlineCount = cb.shopping.online?.count || 0;
    const storeCount = cb.shopping.store?.count || 0;
    const onlineItemsBought = cb.shopping.online?.itemsPurchasedCount || 0;
    const storeItemsBought = cb.shopping.store?.itemsPurchasedCount || 0;
    const totalItemsBought = cb.shopping.itemsPurchasedCount || 0;
    document.getElementById('shCountNote').textContent = `${onlineCount} online + ${storeCount} store (${totalItemsBought} items bought)`;
    const onlineItemsEl = document.getElementById('shOnlineItemsNote');
    if (onlineItemsEl) onlineItemsEl.textContent = `${onlineCount} orders · ${onlineItemsBought} items purchased`;
    const storeItemsEl = document.getElementById('shStoreItemsNote');
    if (storeItemsEl) storeItemsEl.textContent = `${storeCount} trips · ${storeItemsBought} items purchased`;

    const futureBox = document.querySelector('.cat-hub-future');
    if (futureBox) {
      futureBox.classList.toggle('hidden', state.settings.preferences?.showFutureForecast === false);
    }

    renderInsuranceDueAlerts();
  }

  function cleanDigits(phone) {
    return String(phone || '').replace(/[^\d+]/g, '');
  }

  function buildInsSmsHref(phone, message) {
    const clean = cleanDigits(phone);
    return `sms:${clean}?body=${encodeURIComponent(message)}`;
  }

  function buildInsWhatsappHref(phone, message) {
    let digits = cleanDigits(phone).replace(/^\+/, '');
    if (/^[6-9]\d{9}$/.test(digits)) {
      digits = `91${digits}`;
    }
    return digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
  }

  async function sendPhoneDueNotification(title, message) {
    let delivered = false;
    if (window.HomeLedgerNative && typeof window.HomeLedgerNative.showNotification === 'function') {
      try {
        window.HomeLedgerNative.showNotification(title, message);
        delivered = true;
      } catch { /* ignore */ }
    } else if (typeof Notification !== 'undefined') {
      try {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
        if (Notification.permission === 'granted') {
          new Notification(title, { body: message, icon: 'icons/icon-192.png' });
          delivered = true;
        }
      } catch { /* ignore */ }
    }
    showToast(delivered ? `Alert sent: ${title}` : `${title} — ${message.slice(0, 70)}...`);
  }

  function maybeFireAutoInsuranceNotification() {
    const alerts = state.insuranceAlerts;
    if (!alerts || !alerts.config?.enabled || !alerts.config?.phoneNotification) return;
    const urgent = (alerts.dueAlerts || []).filter((a) => a.urgency === 'overdue' || a.urgency === 'due_today');
    for (const item of urgent) {
      if (state.notifiedInsuranceIds.has(item.id)) continue;
      state.notifiedInsuranceIds.add(item.id);
      sendPhoneDueNotification(`Insurance ${item.urgency === 'overdue' ? 'Overdue' : 'Due Today'}: ${item.title}`, item.message);
      break;
    }
  }

  const INS_MESSAGE_PRESETS = {
    polite: 'Reminder: Your {type} ({policy}) premium of {currency}{amount} is {status_text} (Due: {due_date}). Please pay via HomeLedger UPI.',
    urgent: 'URGENT INSURANCE DUE: {policy} ({type}) — {currency}{amount} is {status_text} (Due date: {due_date}). Pay today to keep policy active.',
    family: 'Hi, friendly reminder to pay {policy} ({type}) premium of {currency}{amount}, {status_text} on {due_date}. Shared from HomeLedger.'
  };

  function renderInsuranceDueAlerts() {
    const alerts = state.insuranceAlerts;
    const titleEl = document.getElementById('insDueSummaryTitle');
    const subEl = document.getElementById('insDueSummarySub');
    const listEl = document.getElementById('insuranceDueList');
    if (!alerts || !listEl) return;

    const cfg = alerts.config || {};
    const phone = cfg.recipientPhone || '';
    const dueList = alerts.dueAlerts || [];
    const upcomingAll = alerts.upcomingPolicies || [];

    if (!cfg.enabled) {
      titleEl.textContent = '🔕 Insurance Due Alerts Paused';
      subEl.textContent = 'Alerts are turned off. Click Configure Message to enable reminders.';
      listEl.innerHTML = '';
      return;
    }

    if (dueList.length > 0) {
      titleEl.textContent = `🔔 ${dueList.length} Insurance ${dueList.length === 1 ? 'Due Alert' : 'Due Alerts'} (${formatMoney(alerts.dueTotal)})`;
      subEl.textContent = `Alert window: within ${cfg.leadDays} day(s) of due date · Ready for Phone Notification, SMS & WhatsApp`;
    } else if (upcomingAll.length > 0) {
      const next = upcomingAll[0];
      titleEl.textContent = '✅ No Urgent Insurance Due This Week';
      subEl.textContent = `Next renewal: ${next.title} on ${formatDisplayDate(next.dueDate)} (${next.statusText}) · Window: ${cfg.leadDays} days`;
    } else {
      titleEl.textContent = '🔔 Insurance Due Messages Ready';
      subEl.textContent = 'Add a planned policy renewal or monthly/yearly insurance entry to receive automatic due messages.';
    }

    const displayItems = dueList.length > 0 ? dueList : upcomingAll.slice(0, 2);
    listEl.innerHTML = displayItems.map((item) => {
      const cardClass = item.urgency === 'overdue' ? 'is-overdue' : (item.urgency === 'due_today' ? 'is-due-today' : '');
      const badgeLabel = item.urgency === 'overdue'
        ? `${Math.abs(item.daysRemaining)}d Overdue`
        : (item.urgency === 'due_today' ? 'Due Today' : `${item.daysRemaining}d Left`);
      const smsHref = buildInsSmsHref(phone, item.message);
      const waHref = buildInsWhatsappHref(phone, item.message);

      return `
        <div class="ins-due-card ${cardClass}" data-ins-id="${escapeHtml(item.id)}">
          <div class="ins-due-card-top">
            <span class="ins-due-title">${escapeHtml(item.title)} · <strong>${escapeHtml(formatMoney(item.amount))}</strong></span>
            <span class="ins-due-badge">${escapeHtml(badgeLabel)} · ${escapeHtml(formatDisplayDate(item.dueDate))}</span>
          </div>
          <div class="ins-due-msg-preview">${escapeHtml(item.message)}</div>
          <div class="ins-due-actions">
            <button type="button" class="mini-btn" data-ins-notify="${escapeHtml(item.id)}">🔔 Notify</button>
            <a class="mini-btn" href="${escapeHtml(smsHref)}" target="_blank" rel="noopener">💬 SMS</a>
            <a class="mini-btn" href="${escapeHtml(waHref)}" target="_blank" rel="noopener">📲 WhatsApp</a>
            <button type="button" class="mini-btn" data-ins-copy="${escapeHtml(item.id)}">📋 Copy</button>
            <button type="button" class="mini-btn mini-upi" data-ins-pay="${escapeHtml(item.id)}">📱 Pay UPI</button>
            ${item.source === 'planned' ? `<button type="button" class="mini-btn" data-ins-paid="${escapeHtml(item.id)}">✅ Mark Paid</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  function updateInsuranceReminderPreview() {
    const previewEl = document.getElementById('insAlertPreviewText');
    const tpl = document.getElementById('insAlertTemplate').value.trim() || INS_MESSAGE_PRESETS.polite;
    const sample = (state.insuranceAlerts?.dueAlerts?.[0]) || (state.insuranceAlerts?.upcomingPolicies?.[0]) || {
      title: 'Family Health Insurance',
      typeLabel: 'Health Insurance',
      amount: 1250,
      dueDate: state.referenceDate,
      statusText: 'due in 3 day(s)',
      daysRemaining: 3
    };
    const calc = window.HomeLedgerCalc;
    const text = calc && calc.formatInsuranceAlertMessage
      ? calc.formatInsuranceAlertMessage(tpl, sample, state.settings.currency || '₹')
      : tpl.replace('{policy}', sample.title).replace('{amount}', String(sample.amount));
    previewEl.textContent = text;
  }

  function openInsuranceReminderModal() {
    const cfg = state.settings.insuranceAlerts || state.insuranceAlerts?.config || {};
    document.getElementById('insAlertEnabled').checked = cfg.enabled !== false;
    document.getElementById('insAlertPhoneNotify').checked = cfg.phoneNotification !== false;
    document.getElementById('insAlertLeadDays').value = String(cfg.leadDays ?? 7);
    document.getElementById('insAlertPhone').value = cfg.recipientPhone || '';
    document.getElementById('insAlertTemplate').value = cfg.template || INS_MESSAGE_PRESETS.polite;
    updateInsuranceReminderPreview();
    document.getElementById('insuranceReminderModal').classList.remove('hidden');
  }

  function closeInsuranceReminderModal() {
    document.getElementById('insuranceReminderModal').classList.add('hidden');
  }

  function renderAll() {
    renderKpis();
    renderCategoryBoxes();
    renderSpendPlan();
    renderPeriodStrip();
    renderChart();
    renderCategoryBreakdown();
    renderAiInsights();
    renderLedger();
  }

  /* -------- Grocery Calculator Rows in Modal -------- */

  function createGroceryRow(item = { name: '', qty: 1, unit: 'pcs', unitPrice: '' }) {
    const row = document.createElement('div');
    row.className = 'grocery-row';
    row.innerHTML = `
      <input type="text" class="g-name" placeholder="Item name (e.g., Shirt / Headphones / Rice)" value="${escapeHtml(item.name || '')}" />
      <input type="number" class="g-qty" step="0.01" min="0.01" value="${item.qty != null ? item.qty : 1}" />
      <select class="g-unit">
        ${['pcs', 'set', 'pack', 'box', 'pair', 'kg', 'g', 'L', 'ml', 'dozen', 'tray', 'bunch']
          .map((u) => `<option value="${u}" ${u === (item.unit || 'pcs') ? 'selected' : ''}>${u}</option>`)
          .join('')}
      </select>
      <input type="number" class="g-price" step="0.01" min="0" placeholder="0.00" value="${item.unitPrice !== '' && item.unitPrice != null ? item.unitPrice : ''}" />
      <div class="grocery-line-total">${formatMoney(0)}</div>
      <button type="button" class="btn btn-icon g-remove" title="Remove item">&times;</button>
    `;

    row.querySelectorAll('input, select').forEach((el) => {
      el.addEventListener('input', recalcGroceryTotal);
    });
    row.querySelector('.g-remove').addEventListener('click', () => {
      row.remove();
      recalcGroceryTotal();
    });

    document.getElementById('groceryRowsContainer').appendChild(row);
    recalcGroceryTotal();
  }

  function collectGroceryItems() {
    if (document.getElementById('txTypeInput').value === 'income') {
      return [];
    }
    if (!document.getElementById('itemizeToggle').checked) {
      return [];
    }
    const rows = Array.from(document.querySelectorAll('#groceryRowsContainer .grocery-row'));
    const items = [];
    for (const row of rows) {
      const name = row.querySelector('.g-name').value.trim();
      const qty = Number(row.querySelector('.g-qty').value);
      const unit = row.querySelector('.g-unit').value;
      const unitPrice = Number(row.querySelector('.g-price').value);
      if (!name && (!Number.isFinite(unitPrice) || unitPrice === 0)) {
        continue;
      }
      items.push({ name, qty, unit, unitPrice });
    }
    return items;
  }

  function recalcGroceryTotal() {
    const rows = Array.from(document.querySelectorAll('#groceryRowsContainer .grocery-row'));
    let sum = 0;
    for (const row of rows) {
      const qty = Number(row.querySelector('.g-qty').value) || 0;
      const price = Number(row.querySelector('.g-price').value) || 0;
      const line = Math.round((qty * price + Number.EPSILON) * 100) / 100;
      row.querySelector('.grocery-line-total').textContent = formatMoney(line);
      sum = Math.round((sum + line + Number.EPSILON) * 100) / 100;
    }

    document.getElementById('groceryCalcTotalBadge').textContent = `Items Total: ${formatMoney(sum)}`;
    if (document.getElementById('itemizeToggle').checked && sum > 0) {
      document.getElementById('amountInput').value = sum.toFixed(2);
    }
  }

  function syncItemizerPresetsForCategory(cat) {
    const isShop = cat === 'online_shopping' || cat === 'shopping';
    document.getElementById('groceryQuickChips')?.classList.toggle('hidden', isShop);
    document.getElementById('shoppingQuickChips')?.classList.toggle('hidden', !isShop);
    const titleEl = document.getElementById('itemizerBoxTitle');
    if (titleEl) {
      titleEl.textContent = isShop
        ? 'Shopping Purchase List (Items, Qty & Price)'
        : 'Item Calculator (All Items, Qty × Price)';
    }
  }

  function openExpenseModal({ mode = 'create', expense = null, groceryPreset = false, shoppingPreset = false, futurePreset = false, salaryPreset = false, defaultCategoryOverride = null, storeNameOverride = '' } = {}) {
    const modal = document.getElementById('expenseModal');
    const errorEl = document.getElementById('expenseFormError');
    errorEl.classList.add('hidden');
    errorEl.textContent = '';

    const txType = expense ? (expense.type || 'expense') : (salaryPreset ? 'income' : 'expense');
    const defaultCategory = expense
      ? expense.category
      : (defaultCategoryOverride || (salaryPreset ? 'salary' : (shoppingPreset ? 'online_shopping' : (groceryPreset ? 'groceries' : (futurePreset ? 'future' : 'daily')))));

    document.getElementById('expenseModalTitle').textContent =
      mode === 'edit'
        ? (txType === 'income' ? 'Edit Salary / Income' : 'Edit Expense')
        : (salaryPreset
          ? 'Add Salary / Income'
          : (storeNameOverride ? `Log ${storeNameOverride} Online Order` : (shoppingPreset ? 'Log Online / Store Purchase Items' : (groceryPreset ? 'New Grocery Bill' : (futurePreset ? 'Plan Future Expense' : 'Add House Expense')))));

    const defaultDate = futurePreset ? shiftDate(state.referenceDate, 7) : state.referenceDate;

    document.getElementById('txTypeInput').value = txType;
    populateModalCategorySelect(txType, defaultCategory);
    syncItemizerPresetsForCategory(defaultCategory);

    document.getElementById('expenseIdInput').value = mode === 'edit' && expense ? expense.id : '';
    document.getElementById('titleInput').value = expense
      ? expense.title
      : (salaryPreset ? 'Monthly Salary' : (storeNameOverride ? `${storeNameOverride} Online Order` : (shoppingPreset ? 'Online Order Items' : (groceryPreset ? 'Grocery Run' : ''))));
    document.getElementById('dateInput').value = expense ? expense.date : defaultDate;
    document.getElementById('amountInput').value = expense ? expense.amount : '';
    document.getElementById('statusInput').value = expense ? (expense.status || 'paid') : (futurePreset ? 'planned' : 'paid');
    document.getElementById('paymentInput').value = expense
      ? expense.paymentMethod
      : (state.settings.preferences?.defaultPaymentMethod || 'UPI / Bank');
    document.getElementById('frequencyInput').value = expense ? expense.frequency : (salaryPreset ? 'monthly' : 'one-time');
    const storeEl = document.getElementById('storeNameInput');
    if (storeEl) storeEl.value = expense ? (expense.storeName || '') : (storeNameOverride || '');
    document.getElementById('notesInput').value = expense ? (expense.notes || '') : '';

    const rowsContainer = document.getElementById('groceryRowsContainer');
    rowsContainer.innerHTML = '';

    const hasItems = txType !== 'income' && expense && Array.isArray(expense.items) && expense.items.length > 0;
    const isShopCategory = defaultCategory === 'online_shopping' || defaultCategory === 'shopping';
    const shouldItemize = txType !== 'income' && Boolean(hasItems || groceryPreset || shoppingPreset || storeNameOverride || isShopCategory);
    document.getElementById('itemizeToggle').checked = shouldItemize;
    document.getElementById('groceryItemsSection').classList.toggle('hidden', !shouldItemize);

    if (hasItems) {
      expense.items.forEach((it) => createGroceryRow(it));
    } else if (shouldItemize) {
      createGroceryRow({ name: '', qty: 1, unit: isShopCategory ? 'pcs' : 'kg', unitPrice: '' });
    }

    recalcGroceryTotal();
    modal.classList.remove('hidden');
    document.getElementById('titleInput').focus();
  }

  function closeExpenseModal() {
    document.getElementById('expenseModal').classList.add('hidden');
  }

  function base64UrlEncode(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlDecode(str) {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }

  async function detectBiometricSupport() {
    const badge = document.getElementById('biometricSupportBadge');
    if (window.HomeLedgerNative && typeof window.HomeLedgerNative.isBiometricAvailable === 'function') {
      const ok = window.HomeLedgerNative.isBiometricAvailable();
      badge.textContent = ok ? 'Phone Biometric / Lock Ready' : 'PIN Lock Ready';
      return ok;
    }
    if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
      badge.textContent = 'PIN Lock Ready (No WebAuthn)';
      return false;
    }
    try {
      const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      badge.textContent = available ? 'Fingerprint / Biometric Ready' : 'PIN Lock Ready (No Sensor)';
      return available;
    } catch {
      badge.textContent = 'PIN Lock Ready';
      return false;
    }
  }

  function syncSecurityUi() {
    const sec = state.settings.security || {};
    const lockEnabled = Boolean(sec.lockEnabled);

    document.getElementById('sidebarLockBtn').classList.toggle('hidden', !lockEnabled);
    document.getElementById('headerLockBtn').classList.toggle('hidden', !lockEnabled);
    document.getElementById('lockNowModalBtn').classList.toggle('hidden', !lockEnabled);
    document.getElementById('disableSecurityBtn').classList.toggle('hidden', !lockEnabled);
    const fpOnlyBtn = document.getElementById('fingerprintOnlyBtn');
    if (fpOnlyBtn) {
      fpOnlyBtn.classList.toggle('hidden', !(sec.fingerprintEnabled && sec.hasPin));
    }

    const statusText = document.getElementById('securityStatusText');
    if (!lockEnabled) {
      statusText.textContent = 'App lock is currently disabled.';
    } else if (sec.fingerprintEnabled && !sec.hasPin) {
      statusText.textContent = 'App lock enabled (Fingerprint Only — Touch Required).';
    } else {
      const methods = [];
      if (sec.fingerprintEnabled) methods.push('Fingerprint / Biometric');
      if (sec.hasPin) methods.push('Security PIN');
      statusText.textContent = `App lock enabled (${methods.join(' + ') || 'Active'}).`;
    }

    const lockScreen = document.getElementById('lockScreen');
    const isUnlocked = Boolean(getSessionToken());
    if (lockEnabled && !isUnlocked) {
      document.getElementById('unlockFingerprintBtn').classList.toggle('hidden', !sec.fingerprintEnabled);
      document.getElementById('unlockPinForm').classList.toggle('hidden', !sec.hasPin);
      const subEl = document.getElementById('lockScreenSubtitle');
      if (subEl) {
        subEl.textContent = sec.fingerprintEnabled && !sec.hasPin
          ? 'Tap Unlock with Fingerprint to verify and open VittaNest.'
          : 'Tap Unlock with Fingerprint or enter your Security PIN to open VittaNest.';
      }
      lockScreen.classList.remove('hidden');
    } else {
      lockScreen.classList.add('hidden');
    }
  }

  async function lockWorkspaceNow(silent = false) {
    setSessionToken('');
    closeSettingsModal();
    syncSecurityUi();
    if (!silent) {
      showToast('VittaNest locked');
    }
    try {
      await apiRequest('/api/security/logout', { method: 'POST' });
    } catch { /* ignore */ }
  }

  function formatBytesLabel(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
  }

  async function renderStorageStats() {
    const info = state.storageInfo || {
      appVersion: '2.0.0',
      entriesCount: state.expenses.length,
      dataBytes: 0,
      backupsCount: 0,
      backupsBytes: 0,
      totalBytes: 0,
      backupPath: 'Phone Internal Vault'
    };
    const totalEl = document.getElementById('storageUsedTotalLabel');
    const entEl = document.getElementById('storageEntriesCount');
    const ledEl = document.getElementById('storageLedgerBytes');
    const bkCntEl = document.getElementById('storageBackupsCount');
    const bkBytesEl = document.getElementById('storageBackupsBytes');
    const noteEl = document.getElementById('storageLocationNote');
    const fillEl = document.getElementById('storageBarFill');
    const verEl = document.getElementById('aboutAppVersion');

    if (!totalEl) return;
    entEl.textContent = String(info.entriesCount || 0);
    ledEl.textContent = formatBytesLabel(info.dataBytes);
    bkCntEl.textContent = String(info.backupsCount || 0);
    bkBytesEl.textContent = formatBytesLabel(info.backupsBytes);
    if (verEl) verEl.textContent = info.appVersion || '2.0.0';

    let quotaNote = '';
    let pct = Math.max(4, Math.min(92, Math.round(((info.totalBytes || 1024) / (5 * 1024 * 1024)) * 100)));
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        if (est && est.quota) {
          quotaNote = ` · Device free quota: ${formatBytesLabel(Math.max(0, est.quota - (est.usage || 0)))}`;
          pct = Math.max(4, Math.min(95, Math.round((((est.usage || info.totalBytes) / est.quota) * 100))));
        }
      } catch { /* ignore */ }
    }
    totalEl.textContent = `${formatBytesLabel(info.totalBytes)} Used`;
    fillEl.style.width = `${pct}%`;
    noteEl.textContent = `Backup Store: ${info.backupPath}${quotaNote}`;
  }

  function switchSettingsTab(tabKey) {
    document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
      const active = btn.dataset.settingsTab === tabKey;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.settings-tab-pane').forEach((pane) => {
      pane.classList.toggle('hidden', pane.dataset.settingsPane !== tabKey);
    });
  }

  function syncThemePickerUi(themeKey) {
    document.querySelectorAll('#themePickerGrid .theme-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === themeKey);
    });
  }

  function openSettingsModal(initialTab = 'account') {
    const acct = state.settings.account || {};
    const prefs = state.settings.preferences || {};
    state.selectedThemeDraft = prefs.themePreset || 'indigo';

    document.getElementById('accountNameInput').value = acct.accountName || 'Primary Household Bank';
    document.getElementById('accountHolderInput').value = acct.accountHolderName || '';
    document.getElementById('bankNameInput').value = acct.bankName || '';
    document.getElementById('accountNumberInput').value = '';
    document.getElementById('accountNumberInput').placeholder = acct.accountNumberMasked && acct.accountNumberMasked !== 'Not set'
      ? `Saved (${acct.accountNumberMasked}) — type to change`
      : 'e.g., 123456789012';
    document.getElementById('ifscInput').value = acct.ifscCode || '';
    document.getElementById('ownerUpiInput').value = acct.upiId || '';
    document.getElementById('openingBalanceInput').value = acct.openingBalance ?? 0;
    document.getElementById('cashInHandInput').value = acct.cashInHand ?? 0;
    document.getElementById('reservePercentInput').value = acct.emergencyReservePercent ?? 20;

    document.getElementById('currencySelect').value = state.settings.currency || '₹';
    document.getElementById('budgetAlertPercentInput').value = String(prefs.budgetAlertPercent ?? 80);
    document.getElementById('dailyBudgetInput').value = state.settings.budgets.daily || 0;
    document.getElementById('weeklyBudgetInput').value = state.settings.budgets.weekly || 0;
    document.getElementById('monthlyBudgetInput').value = state.settings.budgets.monthly || 0;
    document.getElementById('groceryBudgetInput').value = state.settings.budgets.grocery || 0;
    document.getElementById('salaryCycleDayInput').value = prefs.salaryCycleDay ?? 1;

    syncThemePickerUi(state.selectedThemeDraft);
    const curLang = prefs.language || (window.HomeLedgerI18n ? window.HomeLedgerI18n.getLanguage() : 'en');
    document.getElementById('settingsLanguageSelect').value = curLang;
    document.getElementById('defaultPeriodSelect').value = prefs.defaultPeriod || 'weekly';
    document.getElementById('hideBalancesPrefInput').checked = Boolean(prefs.hideBalances);
    document.getElementById('compactModePrefInput').checked = Boolean(prefs.compactMode);
    document.getElementById('defaultPaymentMethodSelect').value = prefs.defaultPaymentMethod || 'UPI / Bank';
    document.getElementById('aiAutoCategorizeInput').checked = prefs.aiAutoCategorize !== false;
    document.getElementById('showFutureForecastInput').checked = prefs.showFutureForecast !== false;
    document.getElementById('taxTaggingEnabledInput').checked = Boolean(prefs.taxTaggingEnabled);
    document.getElementById('confirmBeforeDeleteInput').checked = prefs.confirmBeforeDelete !== false;
    document.getElementById('autoLockMinutesSelect').value = String(prefs.autoLockMinutes ?? 0);
    document.getElementById('lockOnBackgroundInput').checked = prefs.lockOnBackground !== false;
    document.getElementById('backupLocationSelect').value = prefs.backupLocation || 'phone_vault';
    document.getElementById('autoBackupDailyInput').checked = prefs.autoBackupDaily !== false;

    state.clearArmedUntil = 0;
    const clrBtn = document.getElementById('clearAllBtn');
    if (clrBtn) clrBtn.textContent = 'Clear All';

    document.getElementById('securityFeedback').textContent = '';
    switchSettingsTab(typeof initialTab === 'string' ? initialTab : 'account');
    detectBiometricSupport();
    syncSecurityUi();
    renderStorageStats();
    document.getElementById('settingsModal').classList.remove('hidden');
  }

  function closeSettingsModal() {
    state.selectedThemeDraft = null;
    applyPreferencesToUi();
    document.getElementById('settingsModal').classList.add('hidden');
  }

  function updateUpiPreview() {
    const pa = document.getElementById('upiPayeeIdInput').value.trim();
    const pn = document.getElementById('upiPayeeNameInput').value.trim() || 'Payee';
    const am = Number(document.getElementById('upiAmountInput').value) || 0;
    const tn = document.getElementById('upiNoteInput').value.trim() || pn;

    const qrBox = document.getElementById('upiQrContainer');
    const previewEl = document.getElementById('upiUriPreview');
    const genericLink = document.getElementById('upiGenericLink');
    const gpayLink = document.getElementById('upiGpayLink');
    const phonepeLink = document.getElementById('upiPhonepeLink');
    const paytmLink = document.getElementById('upiPaytmLink');

    if (!pa || !window.HomeLedgerUPI) {
      qrBox.innerHTML = '<span class="panel-subtitle">Enter Payee UPI ID to generate QR</span>';
      previewEl.textContent = 'Enter UPI ID & amount to generate payment link';
      [genericLink, gpayLink, phonepeLink, paytmLink].forEach((a) => { a.href = '#'; });
      return;
    }

    const links = window.HomeLedgerUPI.buildUpiLinks({ pa, pn, am, tn });
    qrBox.innerHTML = window.HomeLedgerUPI.renderQrSvg(links.upiUri, 184);
    previewEl.textContent = links.upiUri;
    genericLink.href = links.upiUri;
    gpayLink.href = links.gpayUri;
    phonepeLink.href = links.phonepeUri;
    paytmLink.href = links.paytmUri;
  }

  function closeBackupModal() {
    document.getElementById('backupModal').classList.add('hidden');
  }

  async function renderBackupHistory() {
    const listEl = document.getElementById('backupHistoryList');
    listEl.innerHTML = '<p class="panel-subtitle">Loading backups...</p>';
    try {
      const data = await apiRequest('/api/backups');
      const backups = data.backups || [];
      if (backups.length === 0) {
        listEl.innerHTML = '<p class="panel-subtitle">No backups saved yet. Click "Back Up Now" above.</p>';
        return;
      }
      const token = getSessionToken();
      listEl.innerHTML = backups.map((b) => {
        const kb = Math.max(1, Math.round((b.sizeBytes || 0) / 1024));
        const dt = new Date(b.createdAt).toLocaleString();
        const dlHref = `/api/backups/${encodeURIComponent(b.filename)}/download${token ? `?token=${encodeURIComponent(token)}` : ''}`;
        return `
          <div class="backup-row">
            <div class="backup-row-meta">
              <strong>${escapeHtml(b.filename)}</strong>
              <span>${escapeHtml(b.kind)} · ${kb} KB · ${escapeHtml(dt)}</span>
            </div>
            <div class="backup-row-actions">
              <a class="btn btn-secondary btn-xs" href="${dlHref}">Download</a>
              <button type="button" class="btn btn-ghost btn-xs" data-restore-file="${escapeHtml(b.filename)}">Restore</button>
            </div>
          </div>
        `;
      }).join('');
    } catch (err) {
      listEl.innerHTML = `<p class="panel-subtitle">${escapeHtml(err.message || 'Failed to load backups')}</p>`;
    }
  }

  function openBackupModal() {
    const token = getSessionToken();
    const quickDl = document.getElementById('quickDownloadBackupLink');
    const csvDl = document.getElementById('backupModalCsvLink');
    if (quickDl) quickDl.href = token ? `/api/backup?token=${encodeURIComponent(token)}` : '/api/backup';
    if (csvDl) csvDl.href = token ? `/api/export.csv?token=${encodeURIComponent(token)}` : '/api/export.csv';
    document.getElementById('backupModal').classList.remove('hidden');
    renderBackupHistory();
  }

  function openUpiModal(prefill = {}) {
    document.getElementById('upiFormError').classList.add('hidden');
    document.getElementById('upiLinkedExpenseId').value = prefill.linkedId || '';
    document.getElementById('upiPayeeNameInput').value = prefill.title || '';
    document.getElementById('upiPayeeIdInput').value = prefill.pa || (state.settings.account?.upiId || '');
    document.getElementById('upiAmountInput').value = prefill.amount || '';
    document.getElementById('upiCategorySelect').value = prefill.category || 'utilities';
    document.getElementById('upiNoteInput').value = prefill.notes || '';
    updateUpiPreview();
    document.getElementById('upiModal').classList.remove('hidden');
    document.getElementById('upiPayeeNameInput').focus();
  }

  function closeUpiModal() {
    document.getElementById('upiModal').classList.add('hidden');
  }

  function formatChatTimestamp() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function scrollChatToBottom() {
    const list = document.getElementById('aiChatbotMessages');
    if (list) list.scrollTop = list.scrollHeight;
  }

  function appendChatMessage(role, text, drafts) {
    const list = document.getElementById('aiChatbotMessages');
    if (!list) return null;

    const msgEl = document.createElement('div');
    msgEl.className = `chat-msg ${role === 'user' ? 'user' : 'bot'}`;

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;

    if (role !== 'user' && Array.isArray(drafts) && drafts.length > 0) {
      const actionWrap = document.createElement('div');
      actionWrap.className = 'ai-draft-actions';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-primary btn-xs';
      saveBtn.textContent = `Save ${drafts.length} Parsed Entry(s)`;
      const draftsToSave = drafts.slice();
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
        try {
          for (const draft of draftsToSave) {
            await apiRequest('/api/expenses', {
              method: 'POST',
              body: JSON.stringify(draft)
            });
          }
          saveBtn.textContent = 'Saved ✓';
          showToast('AI parsed entry(s) saved');
          appendChatMessage('bot', `Done! Saved ${draftsToSave.length} ${draftsToSave.length > 1 ? 'entries' : 'entry'} to your ledger.`);
          await loadDashboard();
        } catch (err) {
          saveBtn.disabled = false;
          saveBtn.textContent = `Save ${draftsToSave.length} Parsed Entry(s)`;
          appendChatMessage('bot', err.message || 'Could not save entry.');
        }
      });
      actionWrap.appendChild(saveBtn);
      bubble.appendChild(actionWrap);
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'chat-time';
    timeEl.textContent = formatChatTimestamp();

    msgEl.appendChild(bubble);
    msgEl.appendChild(timeEl);
    list.appendChild(msgEl);
    scrollChatToBottom();
    return msgEl;
  }

  function ensureChatbotWelcome() {
    const list = document.getElementById('aiChatbotMessages');
    if (!list || list.children.length > 0) return;
    appendChatMessage(
      'bot',
      'Hi! I am your VittaNest AI Assistant. Ask about your safe balance, salary, current bills, insurance dues, shopping, or type any expense like "tea 20 and auto 40" to log it.'
    );
  }

  function openAiChatbot() {
    const win = document.getElementById('aiChatbotWindow');
    const launcher = document.getElementById('floatingAiBtn');
    if (!win) return;
    ensureChatbotWelcome();
    win.classList.remove('hidden');
    if (launcher) launcher.setAttribute('aria-expanded', 'true');
    scrollChatToBottom();
    const inputEl = document.getElementById('aiChatInput');
    if (inputEl) inputEl.focus();
  }

  function closeAiChatbot() {
    const win = document.getElementById('aiChatbotWindow');
    const launcher = document.getElementById('floatingAiBtn');
    if (win) win.classList.add('hidden');
    if (launcher) launcher.setAttribute('aria-expanded', 'false');
  }

  function toggleAiChatbot() {
    const win = document.getElementById('aiChatbotWindow');
    if (!win) return;
    if (win.classList.contains('hidden')) {
      openAiChatbot();
    } else {
      closeAiChatbot();
    }
  }

  function resetAiChatbot() {
    const list = document.getElementById('aiChatbotMessages');
    if (list) list.innerHTML = '';
    ensureChatbotWelcome();
  }

  async function runAiChat(question) {
    const cleanQ = String(question || '').trim();
    if (!cleanQ || state.chatInFlight) return;
    openAiChatbot();
    appendChatMessage('user', cleanQ);

    const list = document.getElementById('aiChatbotMessages');
    const typingEl = document.createElement('div');
    typingEl.className = 'chat-msg bot';
    typingEl.innerHTML = '<div class="chat-bubble"><div class="chat-typing-dots" aria-label="AI typing"><span></span><span></span><span></span></div></div>';
    if (list) {
      list.appendChild(typingEl);
      scrollChatToBottom();
    }

    state.chatInFlight = true;
    try {
      const data = await apiRequest('/api/ai/assist', {
        method: 'POST',
        body: JSON.stringify({ question: cleanQ, date: state.referenceDate })
      });
      typingEl.remove();
      appendChatMessage('bot', data.reply || 'No response generated.', data.drafts);
    } catch (err) {
      typingEl.remove();
      appendChatMessage('bot', err.message || 'AI request failed.');
    } finally {
      state.chatInFlight = false;
    }
  }

  function bindEvents() {
    // Language Switcher (English / Tamil)
    if (window.HomeLedgerI18n) {
      const currentLang = window.HomeLedgerI18n.getLanguage();
      document.getElementById('languageSelect').value = currentLang;
      document.getElementById('mobileLanguageSelect').value = currentLang;
      const settingsLangEl = document.getElementById('settingsLanguageSelect');
      if (settingsLangEl) settingsLangEl.value = currentLang;
      window.HomeLedgerI18n.apply(currentLang);

      const syncLang = (lang) => {
        window.HomeLedgerI18n.setLanguage(lang);
        document.getElementById('languageSelect').value = lang;
        document.getElementById('mobileLanguageSelect').value = lang;
        if (settingsLangEl) settingsLangEl.value = lang;
      };
      document.getElementById('languageSelect').addEventListener('change', (e) => syncLang(e.target.value));
      document.getElementById('mobileLanguageSelect').addEventListener('change', (e) => syncLang(e.target.value));
      settingsLangEl?.addEventListener('change', (e) => syncLang(e.target.value));
    }

    // Sidebar Drawer Open / Close (Mobile Slide-Over & Desktop Collapse)
    const appSidebar = document.getElementById('appSidebar');
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');
    const closeMobileDrawer = () => {
      appSidebar?.classList.remove('is-open');
      sidebarBackdrop?.classList.add('hidden');
    };
    const openMobileDrawer = () => {
      appSidebar?.classList.add('is-open');
      sidebarBackdrop?.classList.remove('hidden');
    };
    document.getElementById('mobileSidebarToggleBtn')?.addEventListener('click', () => {
      if (appSidebar?.classList.contains('is-open')) closeMobileDrawer();
      else openMobileDrawer();
    });
    document.getElementById('desktopSidebarToggleBtn')?.addEventListener('click', () => {
      if (window.innerWidth <= 960) {
        openMobileDrawer();
      } else {
        document.body.classList.toggle('sidebar-collapsed');
      }
    });
    document.getElementById('sidebarCloseBtn')?.addEventListener('click', closeMobileDrawer);
    sidebarBackdrop?.addEventListener('click', closeMobileDrawer);

    // Clean Quick Actions Dropdown (top header)
    const topMoreBtn = document.getElementById('topMoreMenuBtn');
    const topMoreDropdown = document.getElementById('topMoreDropdown');
    topMoreBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = topMoreDropdown.classList.contains('hidden');
      topMoreDropdown.classList.toggle('hidden', !willOpen);
      topMoreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (topMoreDropdown && !topMoreDropdown.classList.contains('hidden') && !e.target.closest('.more-menu-wrap')) {
        topMoreDropdown.classList.add('hidden');
        topMoreBtn?.setAttribute('aria-expanded', 'false');
      }
    });
    topMoreDropdown?.addEventListener('click', () => {
      topMoreDropdown.classList.add('hidden');
      topMoreBtn?.setAttribute('aria-expanded', 'false');
    });

    // Sidebar & Mobile Bottom Nav + Brand home click
    document.querySelectorAll('.brand').forEach((el) => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => { closeMobileDrawer(); applyWorkspaceNav('overview'); });
    });

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => { closeMobileDrawer(); applyWorkspaceNav(btn.dataset.nav); });
    });

    document.getElementById('resetWorkspaceBtn').addEventListener('click', () => {
      setActivePeriodTab('weekly');
      applyWorkspaceNav('overview');
    });

    document.getElementById('floatingAiBtn').addEventListener('click', () => toggleAiChatbot());
    document.getElementById('openAiChatbotFromInsightsBtn').addEventListener('click', () => openAiChatbot());
    document.getElementById('closeAiChatBtn').addEventListener('click', () => closeAiChatbot());
    document.getElementById('resetAiChatBtn').addEventListener('click', () => resetAiChatbot());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const chatWin = document.getElementById('aiChatbotWindow');
        if (chatWin && !chatWin.classList.contains('hidden')) {
          closeAiChatbot();
        }
      }
    });

    const refInput = document.getElementById('referenceDateInput');
    refInput.value = state.referenceDate;

    refInput.addEventListener('change', () => {
      if (refInput.value) {
        state.referenceDate = refInput.value;
        loadDashboard();
      }
    });

    document.getElementById('todayBtn').addEventListener('click', () => {
      state.referenceDate = formatLocalDate(new Date());
      refInput.value = state.referenceDate;
      loadDashboard();
    });

    document.getElementById('prevPeriodBtn').addEventListener('click', () => {
      if (state.period === 'monthly') {
        state.referenceDate = shiftMonth(state.referenceDate, -1);
      } else if (state.period === 'weekly') {
        state.referenceDate = shiftDate(state.referenceDate, -7);
      } else {
        state.referenceDate = shiftDate(state.referenceDate, -1);
      }
      refInput.value = state.referenceDate;
      loadDashboard();
    });

    document.getElementById('nextPeriodBtn').addEventListener('click', () => {
      if (state.period === 'monthly') {
        state.referenceDate = shiftMonth(state.referenceDate, 1);
      } else if (state.period === 'weekly') {
        state.referenceDate = shiftDate(state.referenceDate, 7);
      } else {
        state.referenceDate = shiftDate(state.referenceDate, 1);
      }
      refInput.value = state.referenceDate;
      loadDashboard();
    });

    // Period Tabs
    document.querySelectorAll('.tab[data-period]').forEach((tab) => {
      tab.addEventListener('click', () => {
        setActivePeriodTab(tab.dataset.period);
        loadDashboard();
      });
    });

    // Quick Small Expense / Bill Form
    document.getElementById('quickSmallForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('quickTitleInput').value.trim();
      const amount = Number(document.getElementById('quickAmountInput').value);
      const category = document.getElementById('quickCategorySelect').value;
      if (!title || !Number.isFinite(amount) || amount <= 0) return;

      const isIncomeCat = state.incomeCategories.some((c) => c.id === category);
      await apiRequest('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          type: isIncomeCat ? 'income' : 'expense',
          title,
          amount,
          category,
          date: state.referenceDate,
          paymentMethod: category === 'petty' ? 'Cash' : 'UPI / Bank',
          frequency: 'one-time',
          status: category === 'future' ? 'planned' : 'paid'
        })
      });
      document.getElementById('quickTitleInput').value = '';
      document.getElementById('quickAmountInput').value = '';
      if (isIncomeCat) {
        setActivePeriodTab('income');
      }
      showToast(`Logged ${title}`);
      await loadDashboard();
    });

    // Quick preset buttons
    document.querySelectorAll('.quick-presets .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (chip.dataset.quickSalary === 'true') {
          openExpenseModal({ mode: 'create', salaryPreset: true });
          return;
        }
        if (chip.dataset.quickFuture === 'true') {
          openExpenseModal({ mode: 'create', futurePreset: true });
          return;
        }
        if (chip.dataset.quickUpi === 'true') {
          openUpiModal();
          return;
        }
        document.getElementById('quickTitleInput').value = chip.dataset.quickTitle || '';
        document.getElementById('quickCategorySelect').value = chip.dataset.quickCat || 'petty';
        document.getElementById('quickAmountInput').value = chip.dataset.quickAmt || '';
        document.getElementById('quickAmountInput').focus();
      });
    });

    // AI Smart Entry Quick Add
    document.getElementById('aiQuickForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('aiNaturalInput');
      const statusEl = document.getElementById('aiQuickStatus');
      const text = inputEl.value.trim();
      if (!text) return;

      statusEl.textContent = 'Parsing with AI...';
      try {
        const res = await apiRequest('/api/ai/quick-add', {
          method: 'POST',
          body: JSON.stringify({ text, date: state.referenceDate })
        });
        inputEl.value = '';
        const names = res.created.map((c) => `${c.title} (${formatMoney(c.amount)})`).join(', ');
        statusEl.textContent = `Logged: ${names}`;
        showToast(`AI added ${res.count} ${res.count > 1 ? 'entries' : 'entry'}`);
        await loadDashboard();
      } catch (err) {
        statusEl.textContent = err.message;
      }
    });

    // AI Assistant Chatbot
    document.getElementById('aiChatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('aiChatInput');
      const q = inputEl.value.trim();
      if (!q) return;
      inputEl.value = '';
      runAiChat(q);
    });

    document.querySelectorAll('#aiPromptChips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const prompt = chip.dataset.aiPrompt;
        if (prompt) runAiChat(prompt);
      });
    });

    // Filters
    let searchTimer = null;
    document.getElementById('searchInput').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.search = e.target.value;
        loadDashboard();
      }, 180);
    });

    document.getElementById('categoryFilter').addEventListener('change', (e) => {
      state.categoryFilter = e.target.value;
      loadDashboard();
    });

    document.getElementById('sortSelect').addEventListener('change', (e) => {
      state.sort = e.target.value;
      state.expenses = sortExpenses(state.expenses);
      renderLedger();
    });

    // Modals open/close
    document.getElementById('openSalaryBtn').addEventListener('click', () => openExpenseModal({ mode: 'create', salaryPreset: true }));
    document.getElementById('boxAddSalaryBtn').addEventListener('click', () => openExpenseModal({ mode: 'create', salaryPreset: true }));
    document.getElementById('boxPlanFutureBtn').addEventListener('click', () => openExpenseModal({ mode: 'create', futurePreset: true }));
    document.getElementById('openExpenseBtn').addEventListener('click', () => openExpenseModal({ mode: 'create' }));
    document.getElementById('openGroceryBtn').addEventListener('click', () => openExpenseModal({ mode: 'create', groceryPreset: true }));
    document.getElementById('openTopOnlineOrderBtn')?.addEventListener('click', () => openExpenseModal({ mode: 'create', shoppingPreset: true, defaultCategoryOverride: 'online_shopping' }));
    document.getElementById('openTopAiChatBtn')?.addEventListener('click', () => openAiChatbot());
    document.getElementById('emptyAddBtn').addEventListener('click', () => openExpenseModal({ mode: 'create' }));
    document.getElementById('closeExpenseModalBtn').addEventListener('click', closeExpenseModal);
    document.getElementById('cancelExpenseBtn').addEventListener('click', closeExpenseModal);

    document.getElementById('txTypeInput').addEventListener('change', (e) => {
      populateModalCategorySelect(e.target.value);
      syncItemizerPresetsForCategory(document.getElementById('categoryInput').value);
    });

    document.getElementById('categoryInput').addEventListener('change', (e) => {
      if (e.target.value === 'future') {
        document.getElementById('statusInput').value = 'planned';
      }
      syncItemizerPresetsForCategory(e.target.value);
    });

    document.getElementById('openBackupModalBtn').addEventListener('click', openBackupModal);
    document.getElementById('closeBackupModalBtn').addEventListener('click', closeBackupModal);
    document.getElementById('closeBackupDoneBtn').addEventListener('click', closeBackupModal);

    document.getElementById('createBackupNowBtn').addEventListener('click', async () => {
      try {
        const res = await apiRequest('/api/backups/create', { method: 'POST' });
        if (res.storageInfo) state.storageInfo = res.storageInfo;
        const loc = state.settings.preferences?.backupLocation || 'phone_vault';
        if (loc === 'downloads_file' || loc === 'both') {
          const full = await apiRequest('/api/backup');
          triggerBrowserDownload(res.filename || `vittanest-backup-${state.referenceDate}.json`, JSON.stringify(full, null, 2), 'application/json;charset=utf-8');
        }
        showToast(`Backup saved (${res.count} entries)`);
        await renderBackupHistory();
      } catch (err) {
        showToast(err.message || 'Backup failed');
      }
    });

    document.getElementById('shareBackupFileBtn')?.addEventListener('click', async () => {
      try {
        const snap = await apiRequest('/api/backup');
        const filename = `vittanest-backup-${state.referenceDate}.json`;
        const content = JSON.stringify(snap, null, 2);
        if (window.HomeLedgerNative && typeof window.HomeLedgerNative.shareBackup === 'function') {
          state.suppressBackgroundLock = true;
          window.HomeLedgerNative.shareBackup(filename, content);
          setTimeout(() => { state.suppressBackgroundLock = false; }, 1200);
          return;
        }
        if (navigator.share) {
          await navigator.share({ title: filename, text: content });
          return;
        }
        triggerBrowserDownload(filename, content, 'application/json;charset=utf-8');
        showToast(`Saved ${filename}`);
      } catch (err) {
        state.suppressBackgroundLock = false;
        showToast(err.message || 'Backup export cancelled');
      }
    });

    document.getElementById('shareVittaNestAppBtn')?.addEventListener('click', async () => {
      const shareText = 'Try VittaNest v2.0 — Private offline household expense, grocery calculator, UPI & insurance reminder app!';
      try {
        if (navigator.share) {
          await navigator.share({ title: 'VittaNest Finance Vault', text: shareText });
          return;
        }
        await navigator.clipboard.writeText(shareText);
        showToast('Recommendation message copied');
      } catch {
        showToast(shareText);
      }
    });

    document.getElementById('backupHistoryList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-restore-file]');
      if (!btn) return;
      const filename = btn.dataset.restoreFile;
      try {
        const res = await apiRequest(`/api/backups/${encodeURIComponent(filename)}/restore`, { method: 'POST' });
        closeBackupModal();
        showToast(`Restored ${res.count} entries from ${filename}`);
        await loadDashboard();
      } catch (err) {
        showToast(err.message || 'Restore failed');
      }
    });

    document.getElementById('modalRestoreBackupInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = await apiRequest('/api/restore', {
          method: 'POST',
          body: JSON.stringify(parsed)
        });
        closeBackupModal();
        showToast(`Restored ${res.count} entries from file`);
        await loadDashboard();
      } catch (err) {
        showToast(err.message || 'Invalid backup file');
      } finally {
        e.target.value = '';
      }
    });
    document.getElementById('openUpiModalBtn').addEventListener('click', () => openUpiModal());
    document.getElementById('spendPlanPayUpiBtn').addEventListener('click', () => openUpiModal());
    document.getElementById('closeUpiModalBtn').addEventListener('click', closeUpiModal);
    document.getElementById('cancelUpiBtn').addEventListener('click', closeUpiModal);

    ['upiPayeeNameInput', 'upiPayeeIdInput', 'upiAmountInput', 'upiNoteInput'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateUpiPreview);
    });

    document.querySelectorAll('#upiForm .chip[data-upi-title]').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.getElementById('upiPayeeNameInput').value = chip.dataset.upiTitle || '';
        document.getElementById('upiCategorySelect').value = chip.dataset.upiCat || 'utilities';
        document.getElementById('upiPayeeIdInput').value = chip.dataset.upiPa || '';
        updateUpiPreview();
        document.getElementById('upiAmountInput').focus();
      });
    });

    document.getElementById('useMyUpiChip').addEventListener('click', () => {
      const savedUpi = state.settings.account?.upiId || '';
      if (!savedUpi) {
        showToast('Save your UPI ID in Account Settings first');
        return;
      }
      document.getElementById('upiPayeeIdInput').value = savedUpi;
      updateUpiPreview();
    });

    document.getElementById('copyUpiLinkBtn').addEventListener('click', async () => {
      const uri = document.getElementById('upiUriPreview').textContent;
      if (!uri || !uri.startsWith('upi://')) return;
      try {
        await navigator.clipboard.writeText(uri);
        showToast('UPI payment link copied');
      } catch {
        showToast('Copy link from preview box');
      }
    });

    document.getElementById('upiForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('upiFormError');
      errBox.classList.add('hidden');
      try {
        const linkedId = document.getElementById('upiLinkedExpenseId').value;
        const title = document.getElementById('upiPayeeNameInput').value.trim();
        const pa = document.getElementById('upiPayeeIdInput').value.trim();
        const amount = Number(document.getElementById('upiAmountInput').value);
        const category = document.getElementById('upiCategorySelect').value;
        const note = document.getElementById('upiNoteInput').value.trim();

        if (!pa.includes('@')) {
          throw new Error('Please enter a valid UPI ID (e.g., name@bank).');
        }
        if (!Number.isFinite(amount) || amount <= 0) {
          throw new Error('Amount must be greater than 0.');
        }

        if (linkedId) {
          await apiRequest(`/api/expenses/${encodeURIComponent(linkedId)}/mark-paid`, {
            method: 'POST',
            body: JSON.stringify({ date: state.referenceDate })
          });
          showToast(`Paid ${title} via UPI`);
        } else {
          await apiRequest('/api/expenses', {
            method: 'POST',
            body: JSON.stringify({
              type: 'expense',
              title,
              category,
              amount,
              date: state.referenceDate,
              paymentMethod: 'UPI / Bank',
              frequency: 'one-time',
              status: 'paid',
              notes: `Paid via UPI (${pa})${note ? ' — ' + note : ''}`
            })
          });
          showToast(`Recorded UPI payment to ${title}`);
        }
        closeUpiModal();
        await loadDashboard();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    document.getElementById('editAccountBalanceBtn').addEventListener('click', () => openSettingsModal('account'));
    document.getElementById('openSettingsBtn').addEventListener('click', () => openSettingsModal('account'));
    document.getElementById('quickBankSetupBtn')?.addEventListener('click', () => openSettingsModal('security'));
    document.getElementById('togglePrivacyMaskBtn')?.addEventListener('click', () => {
      const current = state.privacyMasked !== null
        ? state.privacyMasked
        : Boolean(state.settings.preferences?.hideBalances);
      state.privacyMasked = !current;
      applyPreferencesToUi();
      renderAll();
      showToast(state.privacyMasked ? 'Amounts hidden (Privacy mode)' : 'Amounts revealed');
    });

    document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchSettingsTab(btn.dataset.settingsTab));
    });

    document.querySelectorAll('#themePickerGrid .theme-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedThemeDraft = btn.dataset.themeChoice;
        syncThemePickerUi(state.selectedThemeDraft);
        applyPreferencesToUi();
      });
    });

    document.getElementById('settingsOpenInsReminderBtn')?.addEventListener('click', () => {
      closeSettingsModal();
      openInsuranceReminderModal();
    });

    document.getElementById('settingsOpenBackupHistoryBtn')?.addEventListener('click', () => {
      closeSettingsModal();
      openBackupModal();
    });

    document.getElementById('restoreTrustBarBtn')?.addEventListener('click', () => {
      const bar = document.getElementById('trustSetupBar');
      if (bar) bar.classList.remove('hidden');
      try { localStorage.removeItem('hl_hide_trust_bar'); } catch { /* ignore */ }
      showToast('Quick Setup bar restored');
    });

    ['pointerdown', 'keydown', 'scroll'].forEach((evt) => {
      window.addEventListener(evt, () => resetAutoLockTimer(), { passive: true });
    });

    window.__homeledgerOnAppBackground = () => {
      if (
        !state.suppressBackgroundLock &&
        state.settings.security?.lockEnabled &&
        state.settings.preferences?.lockOnBackground !== false &&
        getSessionToken()
      ) {
        lockWorkspaceNow(true);
      }
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && window.__homeledgerOnAppBackground) {
        window.__homeledgerOnAppBackground();
      }
    });
    document.getElementById('sidebarLockBtn').addEventListener('click', () => lockWorkspaceNow(false));
    document.getElementById('headerLockBtn').addEventListener('click', () => lockWorkspaceNow(false));
    document.getElementById('lockNowModalBtn').addEventListener('click', () => lockWorkspaceNow(false));
    document.getElementById('closeSettingsModalBtn').addEventListener('click', closeSettingsModal);
    document.getElementById('cancelSettingsBtn').addEventListener('click', closeSettingsModal);

    // Security PIN setup
    document.getElementById('savePinBtn').addEventListener('click', async () => {
      const pin = document.getElementById('newPinInput').value.trim();
      const feedback = document.getElementById('securityFeedback');
      try {
        const res = await apiRequest('/api/security/pin', {
          method: 'POST',
          body: JSON.stringify({ pin })
        });
        state.settings = res.settings;
        setSessionToken(res.sessionToken);
        document.getElementById('newPinInput').value = '';
        const bgChk = document.getElementById('lockOnBackgroundInput');
        if (bgChk) bgChk.checked = res.settings.preferences?.lockOnBackground !== false;
        feedback.textContent = 'Security PIN saved and app lock enabled.';
        syncSecurityUi();
        showToast('Security PIN enabled');
      } catch (err) {
        feedback.textContent = err.message;
      }
    });

    // Fingerprint / WebAuthn platform enrollment (or native Android biometric)
    document.getElementById('enableFingerprintBtn').addEventListener('click', async () => {
      const feedback = document.getElementById('securityFeedback');
      try {
        let credentialId = null;
        if (window.HomeLedgerNative && typeof window.HomeLedgerNative.verifyBiometric === 'function') {
          window.__homeledgerBioResolve = null;
          state.suppressBackgroundLock = true;
          const proof = await new Promise((resolve, reject) => {
            window.__homeledgerBioResolve = (success, msg, bioProof) => {
              state.suppressBackgroundLock = false;
              if (success === true && bioProof) resolve(bioProof);
              else reject(new Error(msg || 'Fingerprint verification cancelled.'));
            };
            window.HomeLedgerNative.verifyBiometric('Register VittaNest Fingerprint', 'Touch your phone fingerprint sensor to register');
          });
          if (proof) credentialId = 'android-native-biometric';
        } else {
          if (!window.PublicKeyCredential) {
            throw new Error('WebAuthn fingerprint is not supported in this browser. Set a Security PIN instead.');
          }
          const challenge = crypto.getRandomValues(new Uint8Array(32));
          const userId = crypto.getRandomValues(new Uint8Array(16));
          const cred = await navigator.credentials.create({
            publicKey: {
              challenge,
              rp: { name: 'VittaNest', id: window.location.hostname },
              user: {
                id: userId,
                name: 'vittanest-owner',
                displayName: 'VittaNest Owner'
              },
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
              authenticatorSelection: {
                authenticatorAttachment: 'platform',
                userVerification: 'required'
              },
              timeout: 60000
            }
          });
          credentialId = base64UrlEncode(cred.rawId);
        }
        const res = await apiRequest('/api/security/fingerprint', {
          method: 'POST',
          body: JSON.stringify({ credentialId })
        });
        state.settings = res.settings;
        setSessionToken(res.sessionToken);
        const bgChk = document.getElementById('lockOnBackgroundInput');
        if (bgChk) bgChk.checked = res.settings.preferences?.lockOnBackground !== false;
        feedback.textContent = 'Fingerprint / Biometric lock registered successfully.';
        syncSecurityUi();
        showToast('Fingerprint lock enabled');
      } catch (err) {
        state.suppressBackgroundLock = false;
        feedback.textContent = err.message || 'Fingerprint enrollment cancelled or unavailable on this device. You can use a Security PIN.';
      }
    });

    document.getElementById('disableSecurityBtn').addEventListener('click', async () => {
      const res = await apiRequest('/api/security/disable', { method: 'POST' });
      state.settings = res.settings;
      setSessionToken('');
      document.getElementById('securityFeedback').textContent = 'Security lock disabled.';
      syncSecurityUi();
      showToast('Security lock disabled');
    });

    document.getElementById('fingerprintOnlyBtn').addEventListener('click', async () => {
      const feedback = document.getElementById('securityFeedback');
      try {
        const res = await apiRequest('/api/security/fingerprint-only', { method: 'POST' });
        state.settings = res.settings;
        feedback.textContent = 'Fingerprint-Only mode enabled (PIN removed).';
        syncSecurityUi();
        showToast('Fingerprint-Only lock active');
      } catch (err) {
        feedback.textContent = err.message;
      }
    });

    async function triggerFingerprintUnlock() {
      if (state.fingerprintAuthInFlight) return;
      const sec = state.settings.security || {};
      if (!sec.lockEnabled || !sec.fingerprintEnabled || getSessionToken()) return;
      state.fingerprintAuthInFlight = true;
      const errBox = document.getElementById('lockErrorBox');
      errBox.classList.add('hidden');
      try {
        const credId = sec.webauthnCredentialId;
        if (window.HomeLedgerNative && typeof window.HomeLedgerNative.verifyBiometric === 'function') {
          state.suppressBackgroundLock = true;
          await new Promise((resolve, reject) => {
            window.__homeledgerBioResolve = (success, msg, bioProof) => {
              state.suppressBackgroundLock = false;
              if (success === true && bioProof) resolve(bioProof);
              else reject(new Error(msg || 'Fingerprint check cancelled.'));
            };
            window.HomeLedgerNative.verifyBiometric('Unlock VittaNest', 'Touch your fingerprint sensor to unlock');
          });
        } else {
          if (!credId) throw new Error('No registered fingerprint found.');
          const assertion = await navigator.credentials.get({
            publicKey: {
              challenge: crypto.getRandomValues(new Uint8Array(32)),
              allowCredentials: [{ type: 'public-key', id: base64UrlDecode(credId) }],
              userVerification: 'required',
              timeout: 60000
            }
          });
          if (!assertion || !assertion.rawId || base64UrlEncode(assertion.rawId) !== credId || !assertion.response?.signature) {
            throw new Error('Fingerprint verification did not match.');
          }
        }
        const verifyRes = await apiRequest('/api/security/verify-fingerprint', {
          method: 'POST',
          body: JSON.stringify({ credentialId: credId || 'android-native-biometric' })
        });
        setSessionToken(verifyRes.sessionToken);
        syncSecurityUi();
        await loadDashboard();
        showToast('Unlocked with fingerprint');
      } catch (err) {
        errBox.textContent = err.message || 'Fingerprint check failed. Touch Fingerprint again or use PIN.';
        errBox.classList.remove('hidden');
      } finally {
        state.suppressBackgroundLock = false;
        state.fingerprintAuthInFlight = false;
      }
    }

    // Unlock via Fingerprint (ONLY when user presses Unlock with Fingerprint button)
    document.getElementById('unlockFingerprintBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      triggerFingerprintUnlock();
    });

    // Unlock via PIN
    document.getElementById('unlockPinForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('lockErrorBox');
      errBox.classList.add('hidden');
      const pin = document.getElementById('unlockPinInput').value.trim();
      try {
        const res = await apiRequest('/api/security/verify-pin', {
          method: 'POST',
          body: JSON.stringify({ pin })
        });
        document.getElementById('unlockPinInput').value = '';
        setSessionToken(res.sessionToken);
        syncSecurityUi();
        await loadDashboard();
        showToast('Workspace unlocked');
      } catch (err) {
        errBox.textContent = err.message || 'Incorrect PIN.';
        errBox.classList.remove('hidden');
      }
    });

    // Grocery itemizer toggle & presets
    document.getElementById('itemizeToggle').addEventListener('change', (e) => {
      const checked = e.target.checked;
      document.getElementById('groceryItemsSection').classList.toggle('hidden', !checked);
      if (checked && document.querySelectorAll('#groceryRowsContainer .grocery-row').length === 0) {
        createGroceryRow({ name: '', qty: 1, unit: 'kg', unitPrice: '' });
      }
      recalcGroceryTotal();
    });

    document.getElementById('addGroceryRowBtn').addEventListener('click', () => {
      createGroceryRow({ name: '', qty: 1, unit: 'kg', unitPrice: '' });
    });

    document.querySelectorAll('.chip[data-item]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const rows = Array.from(document.querySelectorAll('#groceryRowsContainer .grocery-row'));
        const emptyRow = rows.find((row) =>
          !row.querySelector('.g-name').value.trim() && !row.querySelector('.g-price').value.trim()
        );
        if (emptyRow) {
          emptyRow.querySelector('.g-name').value = chip.dataset.item;
          emptyRow.querySelector('.g-qty').value = 1;
          emptyRow.querySelector('.g-unit').value = chip.dataset.unit;
          emptyRow.querySelector('.g-price').value = Number(chip.dataset.price);
          recalcGroceryTotal();
        } else {
          createGroceryRow({
            name: chip.dataset.item,
            qty: 1,
            unit: chip.dataset.unit,
            unitPrice: Number(chip.dataset.price)
          });
        }
      });
    });

    // Save Transaction
    document.getElementById('expenseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = document.getElementById('expenseFormError');
      errorEl.classList.add('hidden');

      try {
        const id = document.getElementById('expenseIdInput').value;
        const items = collectGroceryItems();
        const payload = {
          type: document.getElementById('txTypeInput').value,
          title: document.getElementById('titleInput').value.trim(),
          category: document.getElementById('categoryInput').value,
          date: document.getElementById('dateInput').value,
          amount: Number(document.getElementById('amountInput').value),
          status: document.getElementById('statusInput').value,
          paymentMethod: document.getElementById('paymentInput').value,
          frequency: document.getElementById('frequencyInput').value,
          storeName: document.getElementById('storeNameInput')?.value.trim() || '',
          notes: document.getElementById('notesInput').value.trim(),
          items
        };

        if (id) {
          await apiRequest(`/api/expenses/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          showToast('Entry updated');
        } else {
          await apiRequest('/api/expenses', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          if (payload.type === 'income') {
            setActivePeriodTab('income');
          } else if (payload.status === 'planned') {
            setActivePeriodTab('future');
          }
          showToast(payload.type === 'income' ? 'Salary / Income added' : 'Entry added');
        }

        closeExpenseModal();
        await loadDashboard();
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.classList.remove('hidden');
      }
    });

    // Ledger row actions
    document.getElementById('expenseTableBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const expense = state.expenses.find((item) => item.id === id);
      if (!expense) return;

      if (action === 'toggle-items') {
        if (state.expandedRows.has(id)) {
          state.expandedRows.delete(id);
        } else {
          state.expandedRows.add(id);
        }
        renderLedger();
      } else if (action === 'pay-upi') {
        openUpiModal({
          linkedId: expense.id,
          title: expense.title,
          amount: expense.amount,
          category: expense.category === 'future' ? 'utilities' : expense.category,
          notes: expense.notes || ''
        });
      } else if (action === 'mark-paid') {
        await apiRequest(`/api/expenses/${encodeURIComponent(id)}/mark-paid`, {
          method: 'POST',
          body: JSON.stringify({ date: state.referenceDate })
        });
        showToast('Marked as paid');
        await loadDashboard();
      } else if (action === 'edit') {
        openExpenseModal({ mode: 'edit', expense });
      } else if (action === 'duplicate') {
        openExpenseModal({
          mode: 'create',
          expense: { ...expense, date: state.referenceDate }
        });
      } else if (action === 'delete') {
        await apiRequest(`/api/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' });
        showToast('Entry deleted');
        await loadDashboard();
      }
    });

    // Save Settings
    document.getElementById('settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const hideBal = document.getElementById('hideBalancesPrefInput').checked;
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          currency: document.getElementById('currencySelect').value,
          account: {
            accountName: document.getElementById('accountNameInput').value.trim(),
            accountHolderName: document.getElementById('accountHolderInput').value.trim(),
            bankName: document.getElementById('bankNameInput').value.trim(),
            accountNumber: document.getElementById('accountNumberInput').value.trim(),
            ifscCode: document.getElementById('ifscInput').value.trim(),
            upiId: document.getElementById('ownerUpiInput').value.trim(),
            openingBalance: Number(document.getElementById('openingBalanceInput').value) || 0,
            cashInHand: Number(document.getElementById('cashInHandInput').value) || 0,
            emergencyReservePercent: Number(document.getElementById('reservePercentInput').value) || 0
          },
          budgets: {
            daily: Number(document.getElementById('dailyBudgetInput').value) || 0,
            weekly: Number(document.getElementById('weeklyBudgetInput').value) || 0,
            monthly: Number(document.getElementById('monthlyBudgetInput').value) || 0,
            grocery: Number(document.getElementById('groceryBudgetInput').value) || 0
          },
          preferences: {
            themePreset: state.selectedThemeDraft || 'indigo',
            language: document.getElementById('settingsLanguageSelect')?.value || 'en',
            defaultPeriod: document.getElementById('defaultPeriodSelect').value || 'weekly',
            budgetAlertPercent: Number(document.getElementById('budgetAlertPercentInput').value) || 80,
            salaryCycleDay: Number(document.getElementById('salaryCycleDayInput').value) || 1,
            hideBalances: hideBal,
            compactMode: document.getElementById('compactModePrefInput').checked,
            autoLockMinutes: Number(document.getElementById('autoLockMinutesSelect').value) || 0,
            lockOnBackground: document.getElementById('lockOnBackgroundInput').checked,
            backupLocation: document.getElementById('backupLocationSelect')?.value || 'phone_vault',
            autoBackupDaily: document.getElementById('autoBackupDailyInput')?.checked !== false,
            defaultPaymentMethod: document.getElementById('defaultPaymentMethodSelect')?.value || 'UPI / Bank',
            aiAutoCategorize: document.getElementById('aiAutoCategorizeInput')?.checked !== false,
            taxTaggingEnabled: Boolean(document.getElementById('taxTaggingEnabledInput')?.checked),
            showFutureForecast: document.getElementById('showFutureForecastInput')?.checked !== false,
            confirmBeforeDelete: document.getElementById('confirmBeforeDeleteInput')?.checked !== false
          }
        })
      });
      state.privacyMasked = hideBal;
      state.selectedThemeDraft = null;
      const chosenLang = document.getElementById('settingsLanguageSelect')?.value;
      if (chosenLang && window.HomeLedgerI18n) {
        window.HomeLedgerI18n.setLanguage(chosenLang);
        document.getElementById('languageSelect').value = chosenLang;
        document.getElementById('mobileLanguageSelect').value = chosenLang;
      }
      closeSettingsModal();
      showToast('Settings saved');
      await loadDashboard();
    });

    document.getElementById('restoreBackupInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = await apiRequest('/api/restore', {
          method: 'POST',
          body: JSON.stringify(parsed)
        });
        closeSettingsModal();
        showToast(`Restored ${res.count} entries from backup`);
        await loadDashboard();
      } catch (err) {
        showToast(err.message || 'Invalid backup file');
      } finally {
        e.target.value = '';
      }
    });

    // Dismissible Quick Setup & Privacy Bar
    const trustBar = document.getElementById('trustSetupBar');
    if (trustBar) {
      try {
        if (localStorage.getItem('hl_hide_trust_bar') === '1') {
          trustBar.classList.add('hidden');
        }
      } catch { /* ignore */ }
      document.getElementById('quickInsAlertBtn')?.addEventListener('click', openInsuranceReminderModal);
      document.getElementById('dismissTrustBarBtn')?.addEventListener('click', () => {
        trustBar.classList.add('hidden');
        try { localStorage.setItem('hl_hide_trust_bar', '1'); } catch { /* ignore */ }
      });
    }

    // Separate Category Box actions (+ Add, Pay UPI, Filter, Insurance Due Messages)
    document.getElementById('openInsuranceReminderBtn').addEventListener('click', openInsuranceReminderModal);
    document.getElementById('insDueConfigBtn').addEventListener('click', openInsuranceReminderModal);
    document.getElementById('closeInsReminderModalBtn').addEventListener('click', closeInsuranceReminderModal);
    document.getElementById('cancelInsReminderBtn').addEventListener('click', closeInsuranceReminderModal);
    document.getElementById('insAlertTemplate').addEventListener('input', updateInsuranceReminderPreview);

    document.querySelectorAll('.ins-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        if (INS_MESSAGE_PRESETS[key]) {
          document.getElementById('insAlertTemplate').value = INS_MESSAGE_PRESETS[key];
          updateInsuranceReminderPreview();
        }
      });
    });

    document.getElementById('insTestNotifyBtn').addEventListener('click', () => {
      const msg = document.getElementById('insAlertPreviewText').textContent || 'Insurance premium due reminder';
      sendPhoneDueNotification('HomeLedger Insurance Due Alert', msg);
    });

    document.getElementById('insSchedulePolicyBtn').addEventListener('click', () => {
      closeInsuranceReminderModal();
      openExpenseModal({ mode: 'create', futurePreset: true, defaultCategoryOverride: 'insurance_health' });
    });

    document.getElementById('insuranceReminderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          insuranceAlerts: {
            enabled: document.getElementById('insAlertEnabled').checked,
            phoneNotification: document.getElementById('insAlertPhoneNotify').checked,
            leadDays: Number(document.getElementById('insAlertLeadDays').value) || 7,
            recipientPhone: document.getElementById('insAlertPhone').value.trim(),
            template: document.getElementById('insAlertTemplate').value.trim()
          }
        })
      });
      closeInsuranceReminderModal();
      showToast('Insurance due message settings saved');
      await loadDashboard();
    });

    document.getElementById('insuranceDueList').addEventListener('click', async (e) => {
      const allPolicies = [...(state.insuranceAlerts?.dueAlerts || []), ...(state.insuranceAlerts?.upcomingPolicies || [])];
      const findItem = (id) => allPolicies.find((x) => x.id === id);

      const notifyBtn = e.target.closest('[data-ins-notify]');
      if (notifyBtn) {
        const item = findItem(notifyBtn.dataset.insNotify);
        if (item) sendPhoneDueNotification(`Insurance Due: ${item.title}`, item.message);
        return;
      }

      const copyBtn = e.target.closest('[data-ins-copy]');
      if (copyBtn) {
        const item = findItem(copyBtn.dataset.insCopy);
        if (item) {
          try {
            await navigator.clipboard.writeText(item.message);
            showToast('Reminder message copied');
          } catch {
            showToast(item.message);
          }
        }
        return;
      }

      const payBtn = e.target.closest('[data-ins-pay]');
      if (payBtn) {
        const item = findItem(payBtn.dataset.insPay);
        if (item) {
          openUpiModal({
            linkedId: item.source === 'planned' ? item.id : '',
            category: item.category,
            title: item.title,
            amount: item.amount,
            notes: `Insurance premium due ${item.dueDate}`
          });
        }
        return;
      }

      const paidBtn = e.target.closest('[data-ins-paid]');
      if (paidBtn) {
        await apiRequest(`/api/expenses/${encodeURIComponent(paidBtn.dataset.insPaid)}/mark-paid`, {
          method: 'POST',
          body: JSON.stringify({ date: state.referenceDate })
        });
        showToast('Insurance premium marked as paid');
        await loadDashboard();
      }
    });

    document.getElementById('categoryBoxesSection').addEventListener('click', (e) => {
      const shopLogBtn = e.target.closest('[data-shop-log]');
      if (shopLogBtn) {
        openExpenseModal({
          mode: 'create',
          shoppingPreset: true,
          defaultCategoryOverride: 'online_shopping',
          storeNameOverride: shopLogBtn.dataset.shopLog || 'Online Store'
        });
        return;
      }
      const addBtn = e.target.closest('[data-box-add]');
      if (addBtn) {
        const cat = addBtn.dataset.boxAdd;
        const isGroc = addBtn.dataset.groceryPreset === 'true';
        const isShop = addBtn.dataset.shoppingPreset === 'true';
        openExpenseModal({ mode: 'create', groceryPreset: isGroc, shoppingPreset: isShop, defaultCategoryOverride: cat });
        return;
      }
      const upiBtn = e.target.closest('[data-box-upi]');
      if (upiBtn) {
        openUpiModal({
          category: upiBtn.dataset.boxUpi,
          title: upiBtn.dataset.upiLabel || 'UPI Payment',
          pa: upiBtn.dataset.upiVpa || ''
        });
        return;
      }
      const filterBtn = e.target.closest('[data-filter-cat]');
      if (filterBtn) {
        setActivePeriodTab('monthly');
        state.categoryFilter = filterBtn.dataset.filterCat;
        loadDashboard().then(() => {
          document.getElementById('ledgerSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    });

    // Install as App modal & PWA prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
    });

    document.getElementById('installAppBtn').addEventListener('click', async () => {
      if (state.deferredInstallPrompt) {
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        return;
      }
      document.getElementById('installModal').classList.remove('hidden');
    });
    document.getElementById('closeInstallModalBtn').addEventListener('click', () => {
      document.getElementById('installModal').classList.add('hidden');
    });
    document.getElementById('closeInstallDoneBtn').addEventListener('click', () => {
      document.getElementById('installModal').classList.add('hidden');
    });

    document.getElementById('loadSampleBtn').addEventListener('click', async () => {
      await apiRequest('/api/seed', { method: 'POST' });
      closeSettingsModal();
      showToast('Sample household data loaded');
      await loadDashboard();
    });

    document.getElementById('clearAllBtn').addEventListener('click', async () => {
      const btn = document.getElementById('clearAllBtn');
      const now = Date.now();
      if (!state.clearArmedUntil || now > state.clearArmedUntil) {
        state.clearArmedUntil = now + 5000;
        btn.textContent = 'Tap Again to Confirm Clear';
        showToast('Tap Clear All again within 5s to confirm');
        return;
      }
      state.clearArmedUntil = 0;
      btn.textContent = 'Clear All';
      await apiRequest('/api/clear', { method: 'POST' });
      closeSettingsModal();
      showToast('All entries cleared');
      await loadDashboard();
    });
  }

  async function bootstrapApp() {
    // Intercept download links when running in offline phone / static host mode
    if (window.__HOMELEDGER_PHONE_ACTIVE__) {
      const statusLabel = document.querySelector('[data-i18n="serverOnline"]');
      if (statusLabel) statusLabel.textContent = 'Phone database ready';
      const compactLabel = document.querySelector('.server-status.compact span:last-child');
      if (compactLabel) compactLabel.textContent = 'Phone DB';
    }
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href*="/api/export.csv"], a[href*="/api/backup"]');
      if (!link || !window.__HOMELEDGER_PHONE_ACTIVE__) return;
      const href = link.getAttribute('href');
      const isCsv = href.includes('export.csv');
      const filename = isCsv
        ? `house-expenses-${state.period}-${state.referenceDate}.csv`
        : `homeledger-backup-${state.referenceDate}.json`;
      handleOfflineDownloadLink(e, href, filename, isCsv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8');
    });

    if ('serviceWorker' in navigator && !window.HomeLedgerNative && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    bindEvents();
    try {
      const secStatus = await apiRequest('/api/security/status');
      state.settings.security = secStatus.security || {};
      if (!secStatus.unlocked) {
        syncSecurityUi();
        return;
      }
      await loadDashboard();
    } catch (err) {
      showToast(err.message || 'Failed to load dashboard');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bootstrapApp();
  });
})();
