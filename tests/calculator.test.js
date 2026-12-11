'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getWeekRange,
  getMonthRange,
  calculateGroceryItemsTotal,
  validateExpenseInput,
  filterExpenses,
  summarizeExpenses,
  buildSpendPlan,
  buildCategoryBoxesSummary,
  buildInsuranceDueAlerts,
  normalizePreferences,
  expensesToCsv
} = require('../lib/calculator');

test('getWeekRange returns Monday-to-Sunday range for mid-week and Sunday dates', () => {
  // 2026-12-09 is Wednesday
  const wedWeek = getWeekRange('2026-12-09');
  assert.equal(wedWeek.start, '2026-12-07');
  assert.equal(wedWeek.end, '2026-12-13');
  assert.equal(wedWeek.days.length, 7);
  assert.equal(wedWeek.days[0].label, 'Mon');
  assert.equal(wedWeek.days[6].label, 'Sun');

  // 2026-12-13 is Sunday -> belongs to same Monday-Sunday week
  const sunWeek = getWeekRange('2026-12-13');
  assert.equal(sunWeek.start, '2026-12-07');
  assert.equal(sunWeek.end, '2026-12-13');
});

test('getMonthRange returns month boundaries and week buckets', () => {
  const feb = getMonthRange('2026-02-15');
  assert.equal(feb.start, '2026-02-01');
  assert.equal(feb.end, '2026-02-28');
  assert.equal(feb.daysInMonth, 28);
  assert.equal(feb.weeks.length, 4);

  const dec = getMonthRange('2026-12-09');
  assert.equal(dec.start, '2026-12-01');
  assert.equal(dec.end, '2026-12-31');
  assert.equal(dec.daysInMonth, 31);
  assert.equal(dec.weeks.length, 5);
});

test('calculateGroceryItemsTotal computes line totals and grand total accurately', () => {
  const result = calculateGroceryItemsTotal([
    { name: 'Rice', qty: 2.5, unit: 'kg', unitPrice: 110 },
    { name: 'Milk', qty: 3, unit: 'L', unitPrice: 64.5 }
  ]);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].lineTotal, 275);
  assert.equal(result.items[1].lineTotal, 193.5);
  assert.equal(result.total, 468.5);
});

test('validateExpenseInput derives amount from grocery items when amount is omitted', () => {
  const validated = validateExpenseInput({
    title: 'Weekly Veggies',
    category: 'groceries',
    date: '2026-12-09',
    items: [
      { name: 'Tomatoes', qty: 2, unit: 'kg', unitPrice: 40 },
      { name: 'Onions', qty: 1.5, unit: 'kg', unitPrice: 50 }
    ]
  });
  assert.equal(validated.amount, 155);
  assert.equal(validated.items.length, 2);
});

test('summarizeExpenses aggregates daily, weekly, monthly, and grocery totals', () => {
  const sample = [
    { id: '1', title: 'Groceries', category: 'groceries', date: '2026-12-09', amount: 500 },
    { id: '2', title: 'Milk', category: 'daily', date: '2026-12-09', amount: 100 },
    { id: '3', title: 'Power Bill', category: 'utilities', date: '2026-12-08', amount: 1200 },
    { id: '4', title: 'Rent', category: 'housing', date: '2026-12-01', amount: 10000 },
    { id: '5', title: 'Old Month', category: 'groceries', date: '2026-11-25', amount: 800 }
  ];

  const summary = summarizeExpenses(sample, '2026-12-09', {
    daily: 1000,
    weekly: 5000,
    monthly: 20000,
    grocery: 6000
  });

  assert.equal(summary.daily.total, 600);
  assert.equal(summary.daily.groceryTotal, 500);
  assert.equal(summary.daily.remaining, 400);

  // Week of 2026-12-09 is Dec 7..Dec 13 -> includes id 1, 2, 3
  assert.equal(summary.weekly.total, 1800);
  assert.equal(summary.weekly.groceryTotal, 500);
  assert.equal(summary.weekly.count, 3);

  // Month Dec 2026 -> includes id 1, 2, 3, 4
  assert.equal(summary.monthly.total, 11800);
  assert.equal(summary.monthly.groceryTotal, 500);
  assert.equal(summary.monthly.nonGroceryTotal, 11300);
  assert.equal(summary.monthly.remaining, 8200);

  assert.equal(summary.allTime.total, 12600);
  assert.equal(summary.allTime.count, 5);
});

test('filterExpenses supports period, category, and item-name search', () => {
  const sample = [
    {
      id: '1',
      title: 'Market Run',
      category: 'groceries',
      date: '2026-12-09',
      amount: 300,
      items: [{ name: 'Basmati Rice', qty: 2, unit: 'kg', unitPrice: 150, lineTotal: 300 }]
    },
    { id: '2', title: 'Cab', category: 'daily', date: '2026-12-09', amount: 150 },
    { id: '3', title: 'Rent', category: 'housing', date: '2026-12-01', amount: 9000 }
  ];

  const dailyGroceries = filterExpenses(sample, {
    period: 'daily',
    date: '2026-12-09',
    category: 'groceries'
  });
  assert.equal(dailyGroceries.length, 1);
  assert.equal(dailyGroceries[0].id, '1');

  const itemSearch = filterExpenses(sample, {
    period: 'monthly',
    date: '2026-12-09',
    search: 'basmati'
  });
  assert.equal(itemSearch.length, 1);
  assert.equal(itemSearch[0].id, '1');
});

test('expensesToCsv neutralizes formula prefixes and formats rows', () => {
  const csv = expensesToCsv([
    {
      id: '1',
      type: 'expense',
      date: '2026-12-09',
      title: '=SUM(A1:A2)',
      category: 'groceries',
      amount: 120.5,
      paymentMethod: 'Cash',
      frequency: 'one-time',
      items: []
    }
  ]);
  assert.match(csv, /^ID,Type,Date,Title,/);
  assert.match(csv, /'=SUM\(A1:A2\)/);
});

test('summarizeExpenses and filterExpenses separate salary income and insurance from expenses', () => {
  const entries = [
    { id: 'sal1', type: 'income', category: 'salary', title: 'Salary', date: '2026-12-01', amount: 50000, status: 'paid' },
    { id: 'ins1', type: 'expense', category: 'insurance', title: 'Health Insurance', date: '2026-12-05', amount: 2000, status: 'paid' },
    { id: 'groc1', type: 'expense', category: 'groceries', title: 'Groceries', date: '2026-12-09', amount: 1000, status: 'paid' }
  ];

  const summary = summarizeExpenses(entries, '2026-12-09', { monthly: 20000 });
  assert.equal(summary.monthly.incomeTotal, 50000);
  assert.equal(summary.monthly.total, 3000);
  assert.equal(summary.monthly.netBalance, 47000);
  assert.equal(summary.monthly.insuranceTotal, 2000);

  const incomeOnly = filterExpenses(entries, { period: 'income', date: '2026-12-09' });
  assert.equal(incomeOnly.length, 1);
  assert.equal(incomeOnly[0].id, 'sal1');

  const monthlyExpensesOnly = filterExpenses(entries, { period: 'monthly', date: '2026-12-09' });
  assert.equal(monthlyExpensesOnly.length, 2);
});

test('buildSpendPlan computes available balance, reserves, safe-to-spend, and daily allowance', () => {
  const entries = [
    { id: 'sal1', type: 'income', category: 'salary', title: 'Salary', date: '2026-12-01', amount: 50000, status: 'paid' },
    { id: 'exp1', type: 'expense', category: 'housing', title: 'Rent', date: '2026-12-02', amount: 15000, status: 'paid' },
    { id: 'fut1', type: 'expense', category: 'utilities', title: 'Next Bill', date: '2026-12-20', amount: 5000, status: 'planned' }
  ];
  const summary = summarizeExpenses(entries, '2026-12-09', {});
  const plan = buildSpendPlan(summary, {
    accountName: 'Home Bank',
    accountHolderName: 'Vasanth',
    bankName: 'HDFC Bank',
    accountNumber: '123456789012',
    ifscCode: 'hdfc0001234',
    upiId: 'vasanth@okhdfcbank',
    openingBalance: 10000,
    cashInHand: 2000,
    emergencyReservePercent: 20
  });

  assert.equal(plan.accountNumberMasked, '•••• 9012');
  assert.equal(plan.ifscCode, 'HDFC0001234');
  assert.equal(plan.upiId, 'vasanth@okhdfcbank');

  // Bank = 10000 + (50000 - 15000) = 45000; Cash = 2000 -> totalAvailable = 47000
  assert.equal(plan.bankBalance, 45000);
  assert.equal(plan.totalAvailable, 47000);
  assert.equal(plan.futureReserved, 5000);
  // 20% of 47000 = 9400 -> safeToSpend = 47000 - 5000 - 9400 = 32600
  assert.equal(plan.emergencyReserve, 9400);
  assert.equal(plan.safeToSpend, 32600);
  assert.equal(plan.allocations.length, 4);
  assert.equal(plan.status, 'healthy');
});

test('buildCategoryBoxesSummary separates Household, Travel, Insurance types, and Shopping', () => {
  const entries = [
    { id: '1', type: 'expense', category: 'groceries', title: 'Rice', date: '2026-12-09', amount: 400, status: 'paid' },
    { id: '2', type: 'expense', category: 'utilities', title: 'Electricity', date: '2026-12-08', amount: 1500, status: 'paid' },
    { id: '3', type: 'expense', category: 'housing', title: 'Rent', date: '2026-12-01', amount: 12000, status: 'paid' },
    { id: '4', type: 'expense', category: 'travel', title: 'Metro', date: '2026-12-09', amount: 120, status: 'paid' },
    { id: '5', type: 'expense', category: 'insurance_health', title: 'Health', date: '2026-12-02', amount: 1100, status: 'paid' },
    { id: '6', type: 'expense', category: 'insurance_vehicle', title: 'Bike Ins', date: '2026-12-03', amount: 900, status: 'paid' },
    { id: '7', type: 'expense', category: 'shopping', title: 'Shoes', date: '2026-12-09', amount: 1800, status: 'paid' },
    {
      id: '8',
      type: 'expense',
      category: 'online_shopping',
      storeName: 'Amazon',
      title: 'Amazon Order',
      date: '2026-12-09',
      amount: 1200,
      status: 'paid',
      items: [{ name: 'Earphones', qty: 2, unit: 'pcs', unitPrice: 600, lineTotal: 1200 }]
    }
  ];
  const boxes = buildCategoryBoxesSummary(entries, '2026-12-09');
  assert.equal(boxes.household.groceries.monthly, 400);
  assert.equal(boxes.household.electricity.monthly, 1500);
  assert.equal(boxes.household.rent.monthly, 12000);
  assert.equal(boxes.household.weekly, 1900);
  assert.equal(boxes.household.monthly, 13900);
  assert.equal(boxes.travel.daily, 120);
  assert.equal(boxes.insurance.types.health.monthly, 1100);
  assert.equal(boxes.insurance.types.vehicle.monthly, 900);
  assert.equal(boxes.insurance.monthly, 2000);
  assert.equal(boxes.shopping.online.daily, 1200);
  assert.equal(boxes.shopping.online.itemsPurchasedCount, 2);
  assert.equal(boxes.shopping.store.daily, 1800);
  assert.equal(boxes.shopping.daily, 3000);
  assert.equal(boxes.overall.total, 19020);

  const validatedShop = validateExpenseInput({
    title: 'Flipkart Order',
    category: 'online_shopping',
    storeName: 'Flipkart',
    date: '2026-12-09',
    items: [
      { name: 'Shirt', qty: 2, unit: 'pcs', unitPrice: 500 },
      { name: 'Watch', qty: 1, unit: 'pcs', unitPrice: 900 }
    ]
  });
  assert.equal(validatedShop.storeName, 'Flipkart');
  assert.equal(validatedShop.amount, 1900);
  assert.equal(validatedShop.items.length, 2);

  const hhOnly = filterExpenses(entries, { period: 'monthly', date: '2026-12-09', category: 'group:household' });
  assert.equal(hhOnly.length, 3);
  const insOnly = filterExpenses(entries, { period: 'monthly', date: '2026-12-09', category: 'group:insurance' });
  assert.equal(insOnly.length, 2);
  const shopAll = filterExpenses(entries, { period: 'monthly', date: '2026-12-09', category: 'group:shopping' });
  assert.equal(shopAll.length, 2);
});

test('buildInsuranceDueAlerts builds overdue, due today, and recurring due reminder messages', () => {
  const entries = [
    { id: 'p1', type: 'expense', category: 'insurance_vehicle', title: 'Bike Policy', date: '2026-12-07', amount: 2500, status: 'planned', frequency: 'yearly' },
    { id: 'p2', type: 'expense', category: 'insurance_health', title: 'Health Floater', date: '2026-11-11', amount: 1500, status: 'paid', frequency: 'monthly' },
    { id: 'p3', type: 'expense', category: 'insurance_life', title: 'Term Plan', date: '2026-12-09', amount: 800, status: 'planned', frequency: 'monthly' }
  ];
  const alerts = buildInsuranceDueAlerts(
    entries,
    {
      currency: '₹',
      insuranceAlerts: {
        enabled: true,
        leadDays: 5,
        recipientPhone: '9876543210',
        template: 'PAY {policy} ({currency}{amount}) {status_text} on {due_date}'
      }
    },
    '2026-12-09'
  );
  assert.equal(alerts.dueAlerts.length, 3);
  assert.equal(alerts.overdueCount, 1);
  assert.equal(alerts.dueTodayCount, 1);
  assert.equal(alerts.dueSoonCount, 1);
  assert.equal(alerts.dueTotal, 4800);
  assert.match(alerts.dueAlerts[0].message, /Bike Policy \(₹2,500\.00\) 2 day\(s\) OVERDUE/);
  assert.equal(alerts.dueAlerts[1].title, 'Term Plan');
  assert.equal(alerts.dueAlerts[2].dueDate, '2026-12-11');
});

test('normalizePreferences clamps values and rejects invalid theme or default period', () => {
  const clean = normalizePreferences({
    themePreset: 'amber',
    language: 'ta',
    defaultPeriod: 'monthly',
    budgetAlertPercent: 90,
    salaryCycleDay: 5,
    hideBalances: true,
    compactMode: true,
    autoLockMinutes: 5,
    lockOnBackground: true,
    backupLocation: 'both',
    defaultPaymentMethod: 'Cash',
    taxTaggingEnabled: true,
    showFutureForecast: false
  });
  assert.equal(clean.themePreset, 'amber');
  assert.equal(clean.language, 'ta');
  assert.equal(clean.defaultPeriod, 'monthly');
  assert.equal(clean.budgetAlertPercent, 90);
  assert.equal(clean.salaryCycleDay, 5);
  assert.equal(clean.hideBalances, true);
  assert.equal(clean.compactMode, true);
  assert.equal(clean.autoLockMinutes, 5);
  assert.equal(clean.lockOnBackground, true);
  assert.equal(clean.backupLocation, 'both');
  assert.equal(clean.defaultPaymentMethod, 'Cash');
  assert.equal(clean.taxTaggingEnabled, true);
  assert.equal(clean.showFutureForecast, false);

  const clamped = normalizePreferences({
    themePreset: 'unknown',
    language: 'fr',
    defaultPeriod: 'yearly',
    budgetAlertPercent: 10,
    salaryCycleDay: 99,
    autoLockMinutes: 999,
    backupLocation: 'invalid'
  });
  assert.equal(clamped.themePreset, 'indigo');
  assert.equal(clamped.language, 'en');
  assert.equal(clamped.defaultPeriod, 'weekly');
  assert.equal(clamped.budgetAlertPercent, 50);
  assert.equal(clamped.salaryCycleDay, 28);
  assert.equal(clamped.autoLockMinutes, 60);
  assert.equal(clamped.backupLocation, 'phone_vault');
});
