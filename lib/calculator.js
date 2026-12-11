(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HomeLedgerCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

const CATEGORIES = [
  { id: 'groceries', label: 'Groceries', color: '#10b981', icon: 'shopping-basket', type: 'expense', group: 'household' },
  { id: 'utilities', label: 'Electricity / Current Bill', color: '#f59e0b', icon: 'zap', type: 'expense', group: 'household' },
  { id: 'housing', label: 'House Rent & Maintenance', color: '#8b5cf6', icon: 'home', type: 'expense', group: 'household' },
  { id: 'daily', label: 'Daily Household', color: '#3b82f6', icon: 'coffee', type: 'expense', group: 'household' },
  { id: 'petty', label: 'Small / Petty', color: '#f97316', icon: 'coins', type: 'expense', group: 'household' },
  { id: 'travel', label: 'Travel & Commute', color: '#0ea5e9', icon: 'car', type: 'expense', group: 'travel' },
  { id: 'insurance_health', label: 'Health Insurance', color: '#7c3aed', icon: 'shield', type: 'expense', group: 'insurance' },
  { id: 'insurance_life', label: 'Life / Term Insurance', color: '#6366f1', icon: 'shield', type: 'expense', group: 'insurance' },
  { id: 'insurance_vehicle', label: 'Vehicle Insurance', color: '#0284c7', icon: 'shield', type: 'expense', group: 'insurance' },
  { id: 'insurance_home', label: 'Home / Other Insurance', color: '#9333ea', icon: 'shield', type: 'expense', group: 'insurance' },
  { id: 'insurance', label: 'Insurance (General)', color: '#6d28d9', icon: 'shield', type: 'expense', group: 'insurance' },
  { id: 'online_shopping', label: 'Online Shopping', color: '#f43f5e', icon: 'globe', type: 'expense', group: 'shopping' },
  { id: 'shopping', label: 'Store / Retail Shopping', color: '#e11d48', icon: 'bag', type: 'expense', group: 'shopping' },
  { id: 'emi', label: 'Loans & EMIs', color: '#be123c', icon: 'credit-card', type: 'expense', group: 'other' },
  { id: 'savings', label: 'Investments & SIP', color: '#16a34a', icon: 'trending-up', type: 'expense', group: 'other' },
  { id: 'dining', label: 'Dining & Takeout', color: '#ef4444', icon: 'utensils', type: 'expense', group: 'other' },
  { id: 'health', label: 'Health & Pharmacy', color: '#ec4899', icon: 'heart-pulse', type: 'expense', group: 'other' },
  { id: 'education', label: 'Education & Books', color: '#4f46e5', icon: 'book', type: 'expense', group: 'other' },
  { id: 'entertainment', label: 'Entertainment', color: '#a855f7', icon: 'film', type: 'expense', group: 'other' },
  { id: 'gifts', label: 'Gifts & Festivals', color: '#d946ef', icon: 'gift', type: 'expense', group: 'other' },
  { id: 'future', label: 'Future Planned', color: '#14b8a6', icon: 'calendar', type: 'expense', group: 'other' },
  { id: 'other', label: 'Other', color: '#64748b', icon: 'layers', type: 'expense', group: 'other' }
];

const INSURANCE_CATEGORY_IDS = new Set([
  'insurance',
  'insurance_health',
  'insurance_life',
  'insurance_vehicle',
  'insurance_home'
]);

const SHOPPING_CATEGORY_IDS = new Set([
  'shopping',
  'online_shopping'
]);

const INCOME_CATEGORIES = [
  { id: 'salary', label: 'Monthly Salary', color: '#059669', icon: 'briefcase', type: 'income' },
  { id: 'freelance', label: 'Freelance / Side Income', color: '#0d9488', icon: 'laptop', type: 'income' },
  { id: 'bonus', label: 'Bonus / Incentive', color: '#22c55e', icon: 'award', type: 'income' },
  { id: 'rental', label: 'Rent / Interest / Dividend', color: '#14b8a6', icon: 'landmark', type: 'income' },
  { id: 'refund', label: 'Cashback & Refunds', color: '#34d399', icon: 'rotate-ccw', type: 'income' },
  { id: 'other_income', label: 'Other Income', color: '#10b981', icon: 'plus-circle', type: 'income' }
];

const ALL_CATEGORIES = [...CATEGORIES, ...INCOME_CATEGORIES];
const VALID_CATEGORY_IDS = new Set(ALL_CATEGORIES.map((c) => c.id));
const INCOME_CATEGORY_IDS = new Set(INCOME_CATEGORIES.map((c) => c.id));
const VALID_FREQUENCIES = new Set(['one-time', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly']);
const VALID_PAYMENT_METHODS = new Set(['UPI / Bank', 'Cash', 'Card', 'Auto-Debit', 'Other']);
const VALID_STATUSES = new Set(['paid', 'planned']);
const VALID_TYPES = new Set(['expense', 'income']);

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseDateParts(dateStr) {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid date string: ${dateStr}. Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

function formatUTCDate(dt) {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, days) {
  const { year, month, day } = parseDateParts(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUTCDate(dt);
}

/**
 * Returns Monday-Sunday week range containing referenceDateStr.
 */
function getWeekRange(referenceDateStr) {
  const { year, month, day } = parseDateParts(referenceDateStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = dt.getUTCDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(dt);
  monday.setUTCDate(dt.getUTCDate() + diffToMonday);

  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const cur = new Date(monday);
    cur.setUTCDate(monday.getUTCDate() + i);
    days.push({
      date: formatUTCDate(cur),
      label: dayNames[i]
    });
  }

  return {
    start: days[0].date,
    end: days[6].date,
    days
  };
}

/**
 * Returns full calendar month range and week buckets for referenceDateStr.
 */
function getMonthRange(referenceDateStr) {
  const { year, month } = parseDateParts(referenceDateStr);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const lastDay = new Date(Date.UTC(year, month, 0));
  const daysInMonth = lastDay.getUTCDate();

  const weeks = [];
  let cursor = 1;
  let weekIdx = 1;
  while (cursor <= daysInMonth) {
    const startDay = cursor;
    const endDay = Math.min(cursor + 6, daysInMonth);
    const startDate = formatUTCDate(new Date(Date.UTC(year, month - 1, startDay)));
    const endDate = formatUTCDate(new Date(Date.UTC(year, month - 1, endDay)));
    weeks.push({
      label: `Week ${weekIdx} (${startDay}-${endDay})`,
      shortLabel: `W${weekIdx}`,
      start: startDate,
      end: endDate
    });
    cursor += 7;
    weekIdx += 1;
  }

  return {
    year,
    month,
    start: formatUTCDate(firstDay),
    end: formatUTCDate(lastDay),
    daysInMonth,
    weeks
  };
}

function calculateGroceryItemsTotal(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { total: 0, items: [] };
  }

  const items = [];
  let total = 0;

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').trim();
    const qty = Number(item.qty);
    const unitPrice = Number(item.unitPrice);
    const unit = item.unit ? String(item.unit).trim().slice(0, 20) : 'pcs';

    if (!name) continue;
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid quantity for grocery item "${name}".`);
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error(`Invalid unit price for grocery item "${name}".`);
    }

    const lineTotal = roundMoney(qty * unitPrice);
    total = roundMoney(total + lineTotal);
    items.push({
      name: name.slice(0, 80),
      qty: roundMoney(qty),
      unit,
      unitPrice: roundMoney(unitPrice),
      lineTotal
    });
  }

  return { total, items };
}

function validateExpenseInput(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Transaction payload must be a JSON object.');
  }

  const title = String(payload.title || '').trim();
  if (!title) {
    throw new Error('Title is required.');
  }

  const category = String(payload.category || 'groceries').trim().toLowerCase();
  if (!VALID_CATEGORY_IDS.has(category)) {
    throw new Error(`Unsupported category "${category}".`);
  }

  let type = payload.type ? String(payload.type).trim().toLowerCase() : null;
  if (!type) {
    type = INCOME_CATEGORY_IDS.has(category) ? 'income' : 'expense';
  }
  if (!VALID_TYPES.has(type)) {
    throw new Error(`Unsupported transaction type "${type}".`);
  }

  const date = String(payload.date || '').trim();
  if (!isValidDateString(date)) {
    throw new Error('Date must be a valid YYYY-MM-DD string.');
  }

  const frequency = String(payload.frequency || 'one-time').trim().toLowerCase();
  if (!VALID_FREQUENCIES.has(frequency)) {
    throw new Error(`Unsupported frequency "${frequency}".`);
  }

  const paymentMethod = String(payload.paymentMethod || 'UPI / Bank').trim();
  const safePaymentMethod = VALID_PAYMENT_METHODS.has(paymentMethod) ? paymentMethod : 'Other';

  const statusInput = payload.status ? String(payload.status).trim().toLowerCase() : null;
  let status = 'paid';
  if (statusInput) {
    if (!VALID_STATUSES.has(statusInput)) {
      throw new Error(`Unsupported status "${statusInput}".`);
    }
    status = statusInput;
  } else if (category === 'future') {
    status = 'planned';
  }

  const { total: itemsTotal, items } = calculateGroceryItemsTotal(payload.items);

  let amount = Number(payload.amount);
  if (items.length > 0 && (!Number.isFinite(amount) || amount <= 0)) {
    amount = itemsTotal;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than 0.');
  }

  return {
    type,
    title: title.slice(0, 120),
    amount: roundMoney(amount),
    category,
    date,
    paymentMethod: safePaymentMethod,
    frequency,
    status,
    storeName: String(payload.storeName || '').trim().slice(0, 60),
    notes: String(payload.notes || '').trim().slice(0, 300),
    items
  };
}

function isPlannedExpense(exp) {
  return exp && exp.status === 'planned';
}

function isIncomeRecord(exp) {
  return exp && (exp.type === 'income' || INCOME_CATEGORY_IDS.has(exp.category));
}

function filterExpenses(expenses, options = {}) {
  const {
    period = 'all',
    date = todayDateString(),
    category = 'all',
    search = ''
  } = options;

  let start = null;
  let end = null;

  if (period === 'daily') {
    parseDateParts(date);
    start = date;
    end = date;
  } else if (period === 'weekly') {
    const range = getWeekRange(date);
    start = range.start;
    end = range.end;
  } else if (period === 'monthly') {
    const range = getMonthRange(date);
    start = range.start;
    end = range.end;
  } else if (period === 'future' || period === 'income') {
    parseDateParts(date);
  }

  const normalizedSearch = String(search || '').trim().toLowerCase();
  const normalizedCategory = String(category || 'all').trim().toLowerCase();

  return expenses
    .filter((exp) => {
      const income = isIncomeRecord(exp);
      const planned = isPlannedExpense(exp);

      if (period === 'income') {
        if (!income) return false;
      } else if (period === 'future') {
        if (income) return false;
        if (!planned && exp.date <= date) return false;
      } else if (period === 'daily' || period === 'weekly' || period === 'monthly') {
        if (income || planned) return false;
        if (start && end && (exp.date < start || exp.date > end)) {
          return false;
        }
      }

      if (normalizedCategory !== 'all') {
        if (normalizedCategory === 'group:household') {
          if (!new Set(['groceries', 'utilities', 'housing', 'daily', 'petty']).has(exp.category)) {
            return false;
          }
        } else if (normalizedCategory === 'group:insurance') {
          if (!INSURANCE_CATEGORY_IDS.has(exp.category)) {
            return false;
          }
        } else if (normalizedCategory === 'group:shopping') {
          if (!SHOPPING_CATEGORY_IDS.has(exp.category)) {
            return false;
          }
        } else if (exp.category !== normalizedCategory) {
          return false;
        }
      }

      if (normalizedSearch) {
        const itemNames = Array.isArray(exp.items)
          ? exp.items.map((it) => it.name).join(' ')
          : '';
        const haystack = `${exp.title} ${exp.notes || ''} ${exp.category} ${exp.type || 'expense'} ${exp.paymentMethod || ''} ${exp.status || ''} ${itemNames}`.toLowerCase();
        if (!haystack.includes(normalizedSearch)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (period === 'future') {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
      } else if (b.date !== a.date) {
        return b.date.localeCompare(a.date);
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
}

function groupByCategory(expenses, categoryPool = CATEGORIES) {
  const map = new Map();
  for (const cat of categoryPool) {
    map.set(cat.id, {
      id: cat.id,
      label: cat.label,
      color: cat.color,
      total: 0,
      count: 0
    });
  }

  let grandTotal = 0;
  for (const exp of expenses) {
    const amt = roundMoney(exp.amount);
    grandTotal = roundMoney(grandTotal + amt);
    const bucket = map.get(exp.category) || map.get('other') || map.get('other_income');
    if (bucket) {
      bucket.total = roundMoney(bucket.total + amt);
      bucket.count += 1;
    }
  }

  return Array.from(map.values())
    .map((entry) => ({
      ...entry,
      percent: grandTotal > 0 ? Math.round((entry.total / grandTotal) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.total - a.total);
}

function computeBudgetStats(total, budget) {
  const safeBudget = roundMoney(budget);
  const safeTotal = roundMoney(total);
  const remaining = roundMoney(safeBudget - safeTotal);
  const percentUsed = safeBudget > 0 ? Math.round((safeTotal / safeBudget) * 1000) / 10 : 0;
  return {
    budget: safeBudget,
    remaining,
    percentUsed
  };
}

function summarizeExpenses(expenses, referenceDateStr = todayDateString(), budgets = {}) {
  const { month: refMonth, year: refYear } = parseDateParts(referenceDateStr);
  const weekRange = getWeekRange(referenceDateStr);
  const monthRange = getMonthRange(referenceDateStr);

  const paidExpenses = expenses.filter((e) => !isPlannedExpense(e) && !isIncomeRecord(e));
  const paidIncome = expenses.filter((e) => !isPlannedExpense(e) && isIncomeRecord(e));
  const futureExpenses = expenses.filter((e) => !isIncomeRecord(e) && (isPlannedExpense(e) || e.date > referenceDateStr));

  const dailyList = paidExpenses.filter((e) => e.date === referenceDateStr);
  const weeklyList = paidExpenses.filter((e) => e.date >= weekRange.start && e.date <= weekRange.end);
  const monthlyList = paidExpenses.filter((e) => e.date >= monthRange.start && e.date <= monthRange.end);

  const dailyIncomeList = paidIncome.filter((e) => e.date === referenceDateStr);
  const weeklyIncomeList = paidIncome.filter((e) => e.date >= weekRange.start && e.date <= weekRange.end);
  const monthlyIncomeList = paidIncome.filter((e) => e.date >= monthRange.start && e.date <= monthRange.end);

  const sumAmount = (list) => list.reduce((acc, e) => roundMoney(acc + e.amount), 0);

  const dailyTotal = sumAmount(dailyList);
  const weeklyTotal = sumAmount(weeklyList);
  const monthlyTotal = sumAmount(monthlyList);
  const allTimeTotal = sumAmount(paidExpenses);

  const dailyIncomeTotal = sumAmount(dailyIncomeList);
  const weeklyIncomeTotal = sumAmount(weeklyIncomeList);
  const monthlyIncomeTotal = sumAmount(monthlyIncomeList);
  const allTimeIncomeTotal = sumAmount(paidIncome);

  const monthlyNetBalance = roundMoney(monthlyIncomeTotal - monthlyTotal);
  const monthlySavingsRatePercent = monthlyIncomeTotal > 0
    ? Math.round((monthlyNetBalance / monthlyIncomeTotal) * 1000) / 10
    : 0;

  const weeklyByDay = weekRange.days.map((d) => {
    const dayItems = weeklyList.filter((e) => e.date === d.date);
    const total = sumAmount(dayItems);
    const groceryTotal = sumAmount(dayItems.filter((e) => e.category === 'groceries'));
    return {
      date: d.date,
      label: d.label,
      total,
      groceryTotal,
      count: dayItems.length
    };
  });

  const monthlyByWeek = monthRange.weeks.map((w) => {
    const bucket = monthlyList.filter((e) => e.date >= w.start && e.date <= w.end);
    return {
      label: w.label,
      shortLabel: w.shortLabel,
      start: w.start,
      end: w.end,
      total: sumAmount(bucket),
      groceryTotal: sumAmount(bucket.filter((e) => e.category === 'groceries')),
      count: bucket.length
    };
  });

  const monthlyGroceryTotal = sumAmount(monthlyList.filter((e) => e.category === 'groceries'));
  const monthlyPettyTotal = sumAmount(monthlyList.filter((e) => e.category === 'petty'));
  const monthlyUtilitiesTotal = sumAmount(monthlyList.filter((e) => e.category === 'utilities'));
  const monthlyTravelTotal = sumAmount(monthlyList.filter((e) => e.category === 'travel'));
  const monthlyInsuranceTotal = sumAmount(monthlyList.filter((e) => INSURANCE_CATEGORY_IDS.has(e.category)));
  const monthlyEmiTotal = sumAmount(monthlyList.filter((e) => e.category === 'emi'));
  const monthlySavingsTotal = sumAmount(monthlyList.filter((e) => e.category === 'savings'));
  const monthlyNonGroceryTotal = roundMoney(monthlyTotal - monthlyGroceryTotal);
  const grocerySharePercent =
    monthlyTotal > 0 ? Math.round((monthlyGroceryTotal / monthlyTotal) * 1000) / 10 : 0;

  const today = todayDateString();
  const { year: todayYear, month: todayMonth, day: todayDay } = parseDateParts(today);
  const isCurrentMonth = refYear === todayYear && refMonth === todayMonth;
  const daysElapsed = isCurrentMonth ? todayDay : monthRange.daysInMonth;
  const monthlyDailyAverage = daysElapsed > 0 ? roundMoney(monthlyTotal / daysElapsed) : 0;
  const projectedMonthlyTotal = isCurrentMonth
    ? roundMoney(monthlyDailyAverage * monthRange.daysInMonth)
    : monthlyTotal;

  const isCurrentWeek = today >= weekRange.start && today <= weekRange.end;
  let weekDaysElapsed = 7;
  if (isCurrentWeek) {
    const idx = weekRange.days.findIndex((d) => d.date === today);
    weekDaysElapsed = idx >= 0 ? idx + 1 : 7;
  }
  const weeklyDailyAverage = roundMoney(weeklyTotal / weekDaysElapsed);

  const next7End = addDays(referenceDateStr, 7);
  const next30End = addDays(referenceDateStr, 30);
  const futureTotal = sumAmount(futureExpenses);
  const next7Total = sumAmount(futureExpenses.filter((e) => e.date >= referenceDateStr && e.date <= next7End));
  const next30Total = sumAmount(futureExpenses.filter((e) => e.date >= referenceDateStr && e.date <= next30End));

  return {
    referenceDate: referenceDateStr,
    daily: {
      date: referenceDateStr,
      total: dailyTotal,
      incomeTotal: dailyIncomeTotal,
      count: dailyList.length,
      groceryTotal: sumAmount(dailyList.filter((e) => e.category === 'groceries')),
      pettyTotal: sumAmount(dailyList.filter((e) => e.category === 'petty')),
      byCategory: groupByCategory(dailyList),
      ...computeBudgetStats(dailyTotal, budgets.daily || 0)
    },
    weekly: {
      start: weekRange.start,
      end: weekRange.end,
      total: weeklyTotal,
      incomeTotal: weeklyIncomeTotal,
      count: weeklyList.length,
      dailyAverage: weeklyDailyAverage,
      groceryTotal: sumAmount(weeklyList.filter((e) => e.category === 'groceries')),
      pettyTotal: sumAmount(weeklyList.filter((e) => e.category === 'petty')),
      byDay: weeklyByDay,
      byCategory: groupByCategory(weeklyList),
      ...computeBudgetStats(weeklyTotal, budgets.weekly || 0)
    },
    monthly: {
      year: refYear,
      month: refMonth,
      start: monthRange.start,
      end: monthRange.end,
      daysInMonth: monthRange.daysInMonth,
      daysElapsed,
      total: monthlyTotal,
      incomeTotal: monthlyIncomeTotal,
      incomeCount: monthlyIncomeList.length,
      netBalance: monthlyNetBalance,
      savingsRatePercent: monthlySavingsRatePercent,
      count: monthlyList.length,
      dailyAverage: monthlyDailyAverage,
      projectedTotal: projectedMonthlyTotal,
      groceryTotal: monthlyGroceryTotal,
      pettyTotal: monthlyPettyTotal,
      utilitiesTotal: monthlyUtilitiesTotal,
      travelTotal: monthlyTravelTotal,
      insuranceTotal: monthlyInsuranceTotal,
      emiTotal: monthlyEmiTotal,
      savingsTotal: monthlySavingsTotal,
      nonGroceryTotal: monthlyNonGroceryTotal,
      grocerySharePercent,
      groceryBudget: computeBudgetStats(monthlyGroceryTotal, budgets.grocery || 0),
      byWeek: monthlyByWeek,
      byCategory: groupByCategory(monthlyList),
      ...computeBudgetStats(monthlyTotal, budgets.monthly || 0)
    },
    income: {
      total: allTimeIncomeTotal,
      monthlyTotal: monthlyIncomeTotal,
      count: paidIncome.length,
      monthlyCount: monthlyIncomeList.length,
      byCategory: groupByCategory(monthlyIncomeList, INCOME_CATEGORIES)
    },
    future: {
      total: futureTotal,
      count: futureExpenses.length,
      next7DaysTotal: next7Total,
      next30DaysTotal: next30Total,
      byCategory: groupByCategory(futureExpenses)
    },
    allTime: {
      total: allTimeTotal,
      incomeTotal: allTimeIncomeTotal,
      netBalance: roundMoney(allTimeIncomeTotal - allTimeTotal),
      count: paidExpenses.length,
      byCategory: groupByCategory(paidExpenses)
    }
  };
}

function buildSpendPlan(summary, account = {}) {
  const openingBalance = roundMoney(account.openingBalance ?? 0);
  const cashInHand = roundMoney(account.cashInHand ?? 0);
  const reservePct = Math.min(80, Math.max(0, Number(account.emergencyReservePercent ?? 20)));

  const netCashFlow = roundMoney((summary?.allTime?.incomeTotal || 0) - (summary?.allTime?.total || 0));
  const bankBalance = roundMoney(openingBalance + netCashFlow);
  const totalAvailable = roundMoney(bankBalance + cashInHand);
  const futureReserved = roundMoney(summary?.future?.total || 0);
  const emergencyReserve = roundMoney(Math.max(0, totalAvailable) * (reservePct / 100));
  const safeToSpend = roundMoney(Math.max(0, totalAvailable - futureReserved - emergencyReserve));

  const daysInMonth = summary?.monthly?.daysInMonth || 30;
  const daysElapsed = summary?.monthly?.daysElapsed || 1;
  const daysLeftInMonth = Math.max(1, daysInMonth - daysElapsed + 1);
  const safeDailySpend = roundMoney(safeToSpend / daysLeftInMonth);
  const safeWeeklySpend = roundMoney(safeDailySpend * Math.min(7, daysLeftInMonth));

  let status = 'healthy';
  let headline = 'Comfortable Account Cushion';
  if (totalAvailable <= 0) {
    status = 'deficit';
    headline = 'Account Balance Exhausted';
  } else if (totalAvailable < futureReserved) {
    status = 'deficit';
    headline = 'Available Balance Below Upcoming Bills';
  } else if (safeToSpend < totalAvailable * 0.15) {
    status = 'tight';
    headline = 'Tight Safe-to-Spend Margin';
  }

  const allocations = [
    { id: 'groceries_daily', label: 'Groceries & Daily Essentials', percent: 40, amount: roundMoney(safeToSpend * 0.4), color: '#10b981' },
    { id: 'bills_travel', label: 'Current Bill, Utilities & Travel', percent: 25, amount: roundMoney(safeToSpend * 0.25), color: '#0ea5e9' },
    { id: 'small_discretionary', label: 'Small / Petty & Discretionary', percent: 15, amount: roundMoney(safeToSpend * 0.15), color: '#f97316' },
    { id: 'savings_topup', label: 'Extra Savings / Insurance Buffer', percent: 20, amount: roundMoney(safeToSpend * 0.2), color: '#1b5e4d' }
  ];

  const maskAcc = (val) => {
    const clean = String(val || '').replace(/\s+/g, '');
    return clean.length >= 4 ? `•••• ${clean.slice(-4)}` : (clean || 'Not set');
  };
  const accountNumberMasked = account.accountNumberMasked || maskAcc(account.accountNumber);

  return {
    accountName: String(account.accountName || 'Primary Household Account').slice(0, 80),
    accountHolderName: String(account.accountHolderName || '').slice(0, 80),
    bankName: String(account.bankName || '').slice(0, 80),
    accountNumberMasked,
    ifscCode: String(account.ifscCode || '').toUpperCase().slice(0, 20),
    upiId: String(account.upiId || '').slice(0, 80),
    openingBalance,
    bankBalance,
    cashInHand,
    totalAvailable,
    futureReserved,
    emergencyReservePercent: reservePct,
    emergencyReserve,
    safeToSpend,
    daysLeftInMonth,
    safeDailySpend,
    safeWeeklySpend,
    status,
    headline,
    allocations
  };
}

function computePeriodTotalsFor(list, referenceDateStr, weekRange, monthRange) {
  const sum = (items) => items.reduce((acc, e) => roundMoney(acc + e.amount), 0);
  const itemsPurchasedCount = list.reduce((acc, e) => {
    if (Array.isArray(e.items) && e.items.length > 0) {
      return acc + e.items.reduce((s, it) => s + (Number(it.qty) || 1), 0);
    }
    return acc;
  }, 0);
  return {
    daily: sum(list.filter((e) => e.date === referenceDateStr)),
    weekly: sum(list.filter((e) => e.date >= weekRange.start && e.date <= weekRange.end)),
    monthly: sum(list.filter((e) => e.date >= monthRange.start && e.date <= monthRange.end)),
    total: sum(list),
    count: list.length,
    itemsPurchasedCount: roundMoney(itemsPurchasedCount)
  };
}

function buildCategoryBoxesSummary(expenses, referenceDateStr = todayDateString()) {
  const weekRange = getWeekRange(referenceDateStr);
  const monthRange = getMonthRange(referenceDateStr);
  const paid = expenses.filter((e) => !isPlannedExpense(e) && !isIncomeRecord(e));
  const byCats = (catIds) => {
    const set = new Set(catIds);
    return computePeriodTotalsFor(paid.filter((e) => set.has(e.category)), referenceDateStr, weekRange, monthRange);
  };

  const groceries = byCats(['groceries']);
  const electricity = byCats(['utilities']);
  const rent = byCats(['housing']);
  const householdOther = byCats(['daily', 'petty']);
  const household = byCats(['groceries', 'utilities', 'housing', 'daily', 'petty']);

  const travel = byCats(['travel']);

  const insHealth = byCats(['insurance_health']);
  const insLife = byCats(['insurance_life']);
  const insVehicle = byCats(['insurance_vehicle']);
  const insHome = byCats(['insurance_home', 'insurance']);
  const insurance = byCats(['insurance_health', 'insurance_life', 'insurance_vehicle', 'insurance_home', 'insurance']);

  const shoppingOnline = byCats(['online_shopping']);
  const shoppingStore = byCats(['shopping']);
  const shopping = byCats(['shopping', 'online_shopping']);
  const overall = computePeriodTotalsFor(paid, referenceDateStr, weekRange, monthRange);

  return {
    referenceDate: referenceDateStr,
    weekRange: { start: weekRange.start, end: weekRange.end },
    monthRange: { start: monthRange.start, end: monthRange.end },
    household: {
      ...household,
      groceries,
      electricity,
      rent,
      householdOther
    },
    travel,
    insurance: {
      ...insurance,
      types: {
        health: insHealth,
        life: insLife,
        vehicle: insVehicle,
        home: insHome
      }
    },
    shopping: {
      ...shopping,
      online: shoppingOnline,
      store: shoppingStore
    },
    overall
  };
}

const DEFAULT_INSURANCE_ALERTS = {
  enabled: true,
  leadDays: 7,
  recipientPhone: '',
  phoneNotification: true,
  template: 'Reminder: Your {type} ({policy}) premium of {currency}{amount} is {status_text} (Due: {due_date}). Please pay via VittaNest UPI.'
};

const VALID_THEME_PRESETS = new Set(['indigo', 'emerald', 'ocean', 'amber', 'dark']);
const VALID_DEFAULT_PERIODS = new Set(['daily', 'weekly', 'monthly']);
const VALID_BACKUP_LOCATIONS = new Set(['phone_vault', 'downloads_file', 'both']);
const VALID_LANGUAGES = new Set(['en', 'ta']);

const DEFAULT_PREFERENCES = {
  themePreset: 'indigo',
  language: 'en',
  defaultPeriod: 'weekly',
  budgetAlertPercent: 80,
  salaryCycleDay: 1,
  hideBalances: false,
  compactMode: false,
  autoLockMinutes: 0,
  lockOnBackground: true,
  backupLocation: 'phone_vault',
  autoBackupDaily: true,
  defaultPaymentMethod: 'UPI / Bank',
  aiAutoCategorize: true,
  taxTaggingEnabled: false,
  showFutureForecast: true,
  confirmBeforeDelete: true
};

function normalizePreferences(raw = {}) {
  const src = raw || {};
  const alertPct = Number(src.budgetAlertPercent);
  const salaryDay = Number(src.salaryCycleDay);
  const autoLock = Number(src.autoLockMinutes);
  return {
    themePreset: VALID_THEME_PRESETS.has(src.themePreset) ? src.themePreset : DEFAULT_PREFERENCES.themePreset,
    language: VALID_LANGUAGES.has(src.language) ? src.language : DEFAULT_PREFERENCES.language,
    defaultPeriod: VALID_DEFAULT_PERIODS.has(src.defaultPeriod) ? src.defaultPeriod : DEFAULT_PREFERENCES.defaultPeriod,
    budgetAlertPercent: Number.isFinite(alertPct) ? Math.min(100, Math.max(50, Math.round(alertPct))) : DEFAULT_PREFERENCES.budgetAlertPercent,
    salaryCycleDay: Number.isFinite(salaryDay) ? Math.min(28, Math.max(1, Math.round(salaryDay))) : DEFAULT_PREFERENCES.salaryCycleDay,
    hideBalances: src.hideBalances !== undefined ? Boolean(src.hideBalances) : DEFAULT_PREFERENCES.hideBalances,
    compactMode: src.compactMode !== undefined ? Boolean(src.compactMode) : DEFAULT_PREFERENCES.compactMode,
    autoLockMinutes: Number.isFinite(autoLock) ? Math.min(60, Math.max(0, Math.round(autoLock))) : DEFAULT_PREFERENCES.autoLockMinutes,
    lockOnBackground: src.lockOnBackground !== undefined ? Boolean(src.lockOnBackground) : DEFAULT_PREFERENCES.lockOnBackground,
    backupLocation: VALID_BACKUP_LOCATIONS.has(src.backupLocation) ? src.backupLocation : DEFAULT_PREFERENCES.backupLocation,
    autoBackupDaily: src.autoBackupDaily !== undefined ? Boolean(src.autoBackupDaily) : DEFAULT_PREFERENCES.autoBackupDaily,
    defaultPaymentMethod: VALID_PAYMENT_METHODS.has(src.defaultPaymentMethod) ? src.defaultPaymentMethod : DEFAULT_PREFERENCES.defaultPaymentMethod,
    aiAutoCategorize: src.aiAutoCategorize !== undefined ? Boolean(src.aiAutoCategorize) : DEFAULT_PREFERENCES.aiAutoCategorize,
    taxTaggingEnabled: src.taxTaggingEnabled !== undefined ? Boolean(src.taxTaggingEnabled) : DEFAULT_PREFERENCES.taxTaggingEnabled,
    showFutureForecast: src.showFutureForecast !== undefined ? Boolean(src.showFutureForecast) : DEFAULT_PREFERENCES.showFutureForecast,
    confirmBeforeDelete: src.confirmBeforeDelete !== undefined ? Boolean(src.confirmBeforeDelete) : DEFAULT_PREFERENCES.confirmBeforeDelete
  };
}

function addMonthsUTC(dateStr, monthsToAdd) {
  const { year, month, day } = parseDateParts(dateStr);
  const target = new Date(Date.UTC(year, month - 1 + monthsToAdd, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return formatUTCDate(target);
}

function diffDaysUTC(fromDateStr, toDateStr) {
  const a = parseDateParts(fromDateStr);
  const b = parseDateParts(toDateStr);
  const t1 = Date.UTC(a.year, a.month - 1, a.day);
  const t2 = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((t2 - t1) / 86400000);
}

function computeNextCycleDate(dateStr, frequency) {
  switch (frequency) {
    case 'daily': return addDays(dateStr, 1);
    case 'weekly': return addDays(dateStr, 7);
    case 'monthly': return addMonthsUTC(dateStr, 1);
    case 'quarterly': return addMonthsUTC(dateStr, 3);
    case 'yearly': return addMonthsUTC(dateStr, 12);
    default: return null;
  }
}

function normalizeInsuranceAlertSettings(raw = {}) {
  const lead = Number(raw.leadDays);
  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_INSURANCE_ALERTS.enabled,
    leadDays: Number.isFinite(lead) ? Math.min(60, Math.max(0, Math.round(lead))) : DEFAULT_INSURANCE_ALERTS.leadDays,
    recipientPhone: String(raw.recipientPhone || '').replace(/[^\d+\s-]/g, '').trim().slice(0, 24),
    phoneNotification: raw.phoneNotification !== undefined ? Boolean(raw.phoneNotification) : DEFAULT_INSURANCE_ALERTS.phoneNotification,
    template: String(raw.template || DEFAULT_INSURANCE_ALERTS.template).trim().slice(0, 400) || DEFAULT_INSURANCE_ALERTS.template
  };
}

function formatInsuranceAlertMessage(template, item, currency = '₹') {
  const amtText = Number(item.amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return String(template || DEFAULT_INSURANCE_ALERTS.template)
    .replace(/\{policy\}/g, item.title || 'Insurance Policy')
    .replace(/\{type\}/g, item.typeLabel || 'Insurance')
    .replace(/\{currency\}/g, currency || '₹')
    .replace(/\{amount\}/g, amtText)
    .replace(/\{due_date\}/g, item.dueDate || '')
    .replace(/\{status_text\}/g, item.statusText || '')
    .replace(/\{days\}/g, String(Math.abs(item.daysRemaining || 0)));
}

function buildInsuranceDueAlerts(expenses, settings = {}, referenceDateStr = todayDateString()) {
  const config = normalizeInsuranceAlertSettings(settings.insuranceAlerts);
  const currency = settings.currency || '₹';
  const catLabelMap = new Map(ALL_CATEGORIES.map((c) => [c.id, c.label]));
  const insList = (expenses || []).filter((e) => !isIncomeRecord(e) && INSURANCE_CATEGORY_IDS.has(e.category));

  const plannedItems = insList.filter((e) => isPlannedExpense(e));
  const plannedKeys = new Set(plannedItems.map((e) => `${e.category}:${String(e.title || '').toLowerCase()}`));

  // Latest paid recurring record per policy key
  const latestPaidRecurring = new Map();
  for (const exp of insList) {
    if (isPlannedExpense(exp)) continue;
    if (!exp.frequency || exp.frequency === 'one-time') continue;
    const key = `${exp.category}:${String(exp.title || '').toLowerCase()}`;
    if (plannedKeys.has(key)) continue;
    const existing = latestPaidRecurring.get(key);
    if (!existing || exp.date > existing.date) {
      latestPaidRecurring.set(key, exp);
    }
  }

  const candidates = [];
  for (const exp of plannedItems) {
    candidates.push({
      id: exp.id,
      title: exp.title,
      category: exp.category,
      typeLabel: catLabelMap.get(exp.category) || 'Insurance',
      amount: roundMoney(exp.amount),
      dueDate: exp.date,
      frequency: exp.frequency || 'one-time',
      source: 'planned',
      notes: exp.notes || ''
    });
  }

  for (const exp of latestPaidRecurring.values()) {
    const nextDue = computeNextCycleDate(exp.date, exp.frequency);
    if (!nextDue) continue;
    candidates.push({
      id: exp.id,
      title: exp.title,
      category: exp.category,
      typeLabel: catLabelMap.get(exp.category) || 'Insurance',
      amount: roundMoney(exp.amount),
      dueDate: nextDue,
      frequency: exp.frequency,
      source: 'recurring',
      lastPaidDate: exp.date,
      notes: exp.notes || ''
    });
  }

  const items = candidates.map((item) => {
    const daysRemaining = diffDaysUTC(referenceDateStr, item.dueDate);
    let urgency = 'upcoming';
    let statusText = `due in ${daysRemaining} day(s)`;
    if (daysRemaining < 0) {
      urgency = 'overdue';
      statusText = `${Math.abs(daysRemaining)} day(s) OVERDUE`;
    } else if (daysRemaining === 0) {
      urgency = 'due_today';
      statusText = 'due TODAY';
    } else if (daysRemaining === 1) {
      urgency = 'due_soon';
      statusText = 'due TOMORROW';
    } else if (daysRemaining <= config.leadDays) {
      urgency = 'due_soon';
    }

    const enriched = { ...item, daysRemaining, urgency, statusText };
    enriched.message = formatInsuranceAlertMessage(config.template, enriched, currency);
    return enriched;
  });

  items.sort((a, b) => a.daysRemaining - b.daysRemaining || b.amount - a.amount);

  const dueAlerts = config.enabled
    ? items.filter((item) => item.daysRemaining <= config.leadDays)
    : [];

  return {
    config,
    referenceDate: referenceDateStr,
    dueAlerts,
    upcomingPolicies: items,
    overdueCount: dueAlerts.filter((i) => i.urgency === 'overdue').length,
    dueTodayCount: dueAlerts.filter((i) => i.urgency === 'due_today').length,
    dueSoonCount: dueAlerts.filter((i) => i.urgency === 'due_soon').length,
    dueTotal: dueAlerts.reduce((acc, i) => roundMoney(acc + i.amount), 0)
  };
}

function escapeCsvCell(value) {
  let str = String(value == null ? '' : value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function expensesToCsv(expenses) {
  const header = [
    'ID',
    'Type',
    'Date',
    'Title',
    'Category',
    'Status',
    'Amount',
    'Payment Method',
    'Frequency',
    'Itemized Grocery List',
    'Notes'
  ];

  const rows = expenses.map((exp) => {
    const itemSummary = Array.isArray(exp.items) && exp.items.length > 0
      ? exp.items.map((it) => `${it.name} (${it.qty} ${it.unit} x ${it.unitPrice} = ${it.lineTotal})`).join('; ')
      : '';
    return [
      exp.id,
      exp.type || 'expense',
      exp.date,
      exp.title,
      exp.category,
      exp.status || 'paid',
      exp.amount.toFixed(2),
      exp.paymentMethod || '',
      exp.frequency || 'one-time',
      itemSummary,
      exp.notes || ''
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.join(','), ...rows].join('\r\n');
}

const exported = {
  CATEGORIES,
  INCOME_CATEGORIES,
  ALL_CATEGORIES,
  INSURANCE_CATEGORY_IDS,
  SHOPPING_CATEGORY_IDS,
  VALID_CATEGORY_IDS,
  INCOME_CATEGORY_IDS,
  VALID_FREQUENCIES,
  VALID_PAYMENT_METHODS,
  VALID_STATUSES,
  VALID_TYPES,
  DEFAULT_INSURANCE_ALERTS,
  DEFAULT_PREFERENCES,
  roundMoney,
  isValidDateString,
  parseDateParts,
  todayDateString,
  addDays,
  getWeekRange,
  getMonthRange,
  calculateGroceryItemsTotal,
  validateExpenseInput,
  filterExpenses,
  groupByCategory,
  summarizeExpenses,
  buildSpendPlan,
  buildCategoryBoxesSummary,
  normalizeInsuranceAlertSettings,
  normalizePreferences,
  formatInsuranceAlertMessage,
  buildInsuranceDueAlerts,
  expensesToCsv
};

return exported;
});
