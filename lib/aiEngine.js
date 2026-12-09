(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./calculator'));
  } else {
    root.HomeLedgerAI = factory(root.HomeLedgerCalc);
  }
})(typeof self !== 'undefined' ? self : this, function (calc) {
  'use strict';

const {
  ALL_CATEGORIES,
  INCOME_CATEGORY_IDS,
  INSURANCE_CATEGORY_IDS,
  todayDateString,
  addDays,
  roundMoney,
  isValidDateString
} = calc;

const CATEGORY_KEYWORDS = [
  {
    id: 'salary',
    words: ['salary', 'paycheck', 'payday', 'wages', 'income credited', 'received salary']
  },
  {
    id: 'freelance',
    words: ['freelance', 'consulting', 'side income', 'client payment']
  },
  {
    id: 'bonus',
    words: ['bonus', 'incentive', 'appraisal']
  },
  {
    id: 'rental',
    words: ['dividend', 'interest', 'rent received', 'rental income']
  },
  {
    id: 'refund',
    words: ['cashback', 'refund', 'reimbursement']
  },
  {
    id: 'insurance_health',
    words: ['health insurance', 'mediclaim', 'medical insurance']
  },
  {
    id: 'insurance_life',
    words: ['life insurance', 'term insurance', 'lic']
  },
  {
    id: 'insurance_vehicle',
    words: ['bike insurance', 'car insurance', 'vehicle insurance', 'motor insurance']
  },
  {
    id: 'insurance_home',
    words: ['home insurance', 'house insurance']
  },
  {
    id: 'insurance',
    words: ['insurance', 'policy', 'premium']
  },
  {
    id: 'emi',
    words: ['emi', 'loan', 'installment', 'credit card bill', 'home loan', 'car loan']
  },
  {
    id: 'savings',
    words: ['sip', 'mutual fund', 'fd', 'rd', 'ppf', 'nps', 'invest', 'investment', 'gold savings']
  },
  {
    id: 'utilities',
    words: ['current bill', 'current', 'electricity', 'electric', 'power bill', 'water bill', 'gas bill', 'cylinder', 'wifi', 'wi-fi', 'internet', 'broadband', 'recharge', 'eb bill', 'utility', 'utilities']
  },
  {
    id: 'travel',
    words: ['travel', 'trip', 'cab', 'uber', 'ola', 'auto', 'rickshaw', 'metro', 'bus', 'train', 'flight', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'commute', 'ticket']
  },
  {
    id: 'groceries',
    words: ['grocery', 'groceries', 'vegetable', 'vegetables', 'veggies', 'fruit', 'fruits', 'rice', 'wheat', 'atta', 'dal', 'oil', 'tomato', 'onion', 'potato', 'egg', 'eggs', 'supermarket', 'kirana', 'provisions', 'pantry']
  },
  {
    id: 'petty',
    words: ['small', 'petty', 'tea', 'coffee', 'chai', 'snack', 'snacks', 'biscuit', 'chocolate', 'tip', 'tips', 'xerox', 'print', 'photocopy', 'ice cream', 'juice', 'paan', 'misc']
  },
  {
    id: 'daily',
    words: ['milk', 'curd', 'bread', 'butter', 'newspaper', 'tiffin', 'daily', 'water can', 'maid']
  },
  {
    id: 'housing',
    words: ['rent', 'maintenance', 'society', 'repair', 'plumber', 'electrician', 'paint', 'house', 'mortgage']
  },
  {
    id: 'dining',
    words: ['dinner', 'lunch', 'breakfast', 'restaurant', 'hotel', 'swiggy', 'zomato', 'food', 'pizza', 'biryani', 'takeout', 'cafe']
  },
  {
    id: 'health',
    words: ['medicine', 'pharmacy', 'medical', 'doctor', 'hospital', 'clinic', 'tablet', 'health', 'checkup', 'lab']
  },
  {
    id: 'education',
    words: ['school', 'tuition', 'fees', 'book', 'books', 'stationery', 'pen', 'notebook', 'course', 'exam']
  },
  {
    id: 'entertainment',
    words: ['movie', 'cinema', 'netflix', 'spotify', 'prime', 'hotstar', 'game', 'subscription', 'outing']
  },
  {
    id: 'gifts',
    words: ['gift', 'festival', 'diwali', 'birthday', 'wedding', 'donation', 'charity']
  },
  {
    id: 'online_shopping',
    words: ['online shopping', 'amazon', 'flipkart', 'myntra', 'meesho', 'ajio', 'nykaa', 'blinkit', 'zepto', 'instamart', 'online order', 'ecommerce']
  },
  {
    id: 'shopping',
    words: ['clothes', 'shirt', 'shoes', 'shopping', 'bag', 'appliance']
  },
  {
    id: 'future',
    words: ['future', 'planned', 'plan', 'upcoming', 'reserve', 'next month']
  }
];

function detectCategory(text, fallback = 'other') {
  const lower = String(text || '').toLowerCase();
  for (const group of CATEGORY_KEYWORDS) {
    for (const word of group.words) {
      if (lower.includes(word)) {
        return group.id;
      }
    }
  }
  return fallback;
}

function detectDateAndStatus(text, referenceDate = todayDateString()) {
  const lower = String(text || '').toLowerCase();
  let date = referenceDate;
  let explicitFuture = false;

  const explicitDateMatch = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (explicitDateMatch && isValidDateString(explicitDateMatch[1])) {
    date = explicitDateMatch[1];
  } else if (lower.includes('yesterday')) {
    date = addDays(referenceDate, -1);
  } else if (lower.includes('tomorrow')) {
    date = addDays(referenceDate, 1);
    explicitFuture = true;
  } else if (lower.includes('next week')) {
    date = addDays(referenceDate, 7);
    explicitFuture = true;
  } else if (lower.includes('next month')) {
    date = addDays(referenceDate, 30);
    explicitFuture = true;
  }

  if (/\b(future|planned|plan|upcoming|later|budget for)\b/.test(lower)) {
    explicitFuture = true;
  }

  const today = todayDateString();
  const status = (explicitFuture || date > today) ? 'planned' : 'paid';
  return { date, status };
}

function detectPaymentMethod(text) {
  const lower = String(text || '').toLowerCase();
  if (/\bcash\b/.test(lower)) return 'Cash';
  if (/\bcard\b|\bcredit\b|\bdebit\b/.test(lower)) return 'Card';
  if (/\bauto\b|\bsip\b|\bdebit\b/.test(lower)) return 'Auto-Debit';
  if (/\bupi\b|\bgpay\b|\bphonepe\b|\bpaytm\b|\bbank\b/.test(lower)) return 'UPI / Bank';
  return 'UPI / Bank';
}

function detectFrequency(text) {
  const lower = String(text || '').toLowerCase();
  if (/\bdaily\b|\bevery day\b/.test(lower)) return 'daily';
  if (/\bweekly\b|\bevery week\b/.test(lower)) return 'weekly';
  if (/\bmonthly\b|\bevery month\b/.test(lower)) return 'monthly';
  if (/\bquarterly\b/.test(lower)) return 'quarterly';
  if (/\byearly\b|\bannual\b/.test(lower)) return 'yearly';
  return 'one-time';
}

function cleanTitle(raw) {
  return raw
    .replace(/\b(add|log|spent|paid|pay|received|got|earned|credited|for|on|rs\.?|inr|usd|\$|₹|€|£|today|yesterday|tomorrow|next week|next month|future|planned|upcoming|cash|card|upi|bank|daily|weekly|monthly|quarterly|yearly|small expense|small|expense)\b/gi, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toTitleCase(str) {
  return String(str || '')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Parses natural language like:
 * - "received salary 55000"
 * - "paid health insurance 1850 monthly"
 * - "paid current bill 1850 today"
 * - "tea 20 and auto 40 small expense"
 * - "groceries milk 65 rice 220 tomatoes 40"
 */
function parseNaturalExpense(text, referenceDate = todayDateString()) {
  const input = String(text || '').trim();
  if (!input) {
    return [];
  }

  const { date, status } = detectDateAndStatus(input, referenceDate);
  const paymentMethod = detectPaymentMethod(input);
  const frequency = detectFrequency(input);
  const overallCategory = detectCategory(input, 'other');

  const pairMatches = Array.from(input.matchAll(/([a-zA-Z][a-zA-Z\s/&]{1,28}?)\s+(?:₹|\$|rs\.?\s*)?(\d+(?:\.\d{1,2})?)/gi));

  if (overallCategory === 'groceries' && pairMatches.length >= 2) {
    const items = [];
    for (const m of pairMatches) {
      const itemName = cleanTitle(m[1]);
      const price = roundMoney(Number(m[2]));
      if (itemName && price > 0) {
        items.push({
          name: toTitleCase(itemName),
          qty: 1,
          unit: 'pcs',
          unitPrice: price
        });
      }
    }
    if (items.length >= 2) {
      const total = items.reduce((acc, it) => roundMoney(acc + it.unitPrice), 0);
      return [{
        type: 'expense',
        title: 'AI Grocery Bill',
        amount: total,
        category: 'groceries',
        date,
        paymentMethod,
        frequency,
        status,
        notes: `Parsed from: "${input}"`,
        items
      }];
    }
  }

  const clauses = input.split(/\s*(?:,|\band\b|\+)\s*/i).filter((c) => c.trim());
  if (clauses.length > 1) {
    const drafts = [];
    for (const clause of clauses) {
      const amtMatch = clause.match(/(\d+(?:\.\d{1,2})?)/);
      if (!amtMatch) continue;
      const amount = roundMoney(Number(amtMatch[1]));
      if (amount <= 0) continue;

      const labelRaw = cleanTitle(clause.replace(amtMatch[0], ''));
      const cat = detectCategory(clause, amount <= 150 ? 'petty' : overallCategory);
      const txType = INCOME_CATEGORY_IDS.has(cat) ? 'income' : 'expense';
      const title = toTitleCase(labelRaw) || (cat === 'petty' ? 'Small Expense' : 'House Entry');
      drafts.push({
        type: txType,
        title,
        amount,
        category: cat,
        date,
        paymentMethod,
        frequency,
        status: txType === 'income' ? 'paid' : status,
        notes: `AI quick entry (${clause.trim()})`,
        items: []
      });
    }
    if (drafts.length > 0) {
      return drafts;
    }
  }

  const numbers = Array.from(input.matchAll(/\b\d+(?:\.\d{1,2})?\b/g))
    .map((m) => m[0])
    .filter((numStr) => !/^\d{4}$/.test(numStr) || !input.includes(`${numStr}-`));

  if (numbers.length === 0) {
    return [];
  }

  const amount = roundMoney(Number(numbers[numbers.length - 1]));
  if (amount <= 0) {
    return [];
  }

  const withoutNum = input.replace(numbers[numbers.length - 1], ' ');
  let title = toTitleCase(cleanTitle(withoutNum));

  let category = overallCategory;
  if (category === 'other' && amount <= 150) {
    category = 'petty';
  }
  const txType = INCOME_CATEGORY_IDS.has(category) ? 'income' : 'expense';

  if (!title) {
    const catObj = ALL_CATEGORIES.find((c) => c.id === category);
    title = catObj ? catObj.label : 'House Entry';
  }
  if (/current/i.test(input) && !/bill/i.test(title)) {
    title = `${title} Bill`;
  }
  if (/insurance/i.test(input) && !/insurance/i.test(title)) {
    title = `${title} Insurance`;
  }

  return [{
    type: txType,
    title,
    amount,
    category,
    date,
    paymentMethod,
    frequency,
    status: txType === 'income' ? 'paid' : status,
    notes: `AI parsed from: "${input}"`,
    items: []
  }];
}

function fmt(amount, currency = '₹') {
  return `${currency}${(Number(amount) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function generateSmartInsights(expenses, summary, currency = '₹', spendPlan = null) {
  const insights = [];
  if (!summary) return insights;

  const { daily, weekly, monthly, future } = summary;

  // 0. Available Balance & Safe-to-Spend plan insight
  if (spendPlan) {
    insights.push({
      type: spendPlan.status === 'deficit' ? 'warning' : (spendPlan.status === 'healthy' ? 'positive' : 'info'),
      title: spendPlan.headline || 'Account Spend Plan',
      detail: `Available: ${fmt(spendPlan.totalAvailable, currency)} (${fmt(spendPlan.futureReserved, currency)} reserved for future, ${fmt(spendPlan.emergencyReserve, currency)} emergency buffer) → Safe daily limit: ${fmt(spendPlan.safeDailySpend, currency)}/day for ${spendPlan.daysLeftInMonth} days left.`
    });
  }

  // 1. Salary vs Expenses Net Balance
  if (monthly.incomeTotal > 0) {
    const isSurplus = monthly.netBalance >= 0;
    insights.push({
      type: isSurplus ? 'positive' : 'warning',
      title: isSurplus ? 'Healthy Monthly Cash Flow' : 'Expenses Exceed Salary',
      detail: `Income ${fmt(monthly.incomeTotal, currency)} vs. Expenses ${fmt(monthly.total, currency)} → Net ${fmt(monthly.netBalance, currency)} (${monthly.savingsRatePercent}% savings rate).`
    });
  } else if (monthly.budget > 0) {
    const over = monthly.percentUsed > 100;
    insights.push({
      type: over ? 'warning' : 'positive',
      title: over ? 'Monthly Budget Exceeded' : 'On Track for Monthly Target',
      detail: `Spent ${fmt(monthly.total, currency)} (${monthly.percentUsed}% of ${fmt(monthly.budget, currency)} budget). Projected month-end: ${fmt(monthly.projectedTotal, currency)}.`
    });
  }

  // 2. Small / Petty expenses leakage check
  const smallCombined = roundMoney(monthly.pettyTotal || 0);
  if (smallCombined > 0) {
    const yearlyImpact = roundMoney(smallCombined * 12);
    insights.push({
      type: 'info',
      title: 'Small Expenses Add Up',
      detail: `Small/petty expenses total ${fmt(smallCombined, currency)} this month (~${fmt(yearlyImpact, currency)}/year). Trimming 20% saves ${fmt(yearlyImpact * 0.2, currency)}/year.`
    });
  }

  // 3. Insurance, Bills & Travel snapshot
  const parts = [];
  if (monthly.insuranceTotal > 0) parts.push(`Insurance: ${fmt(monthly.insuranceTotal, currency)}`);
  if (monthly.utilitiesTotal > 0) parts.push(`Current/Utilities: ${fmt(monthly.utilitiesTotal, currency)}`);
  if (monthly.travelTotal > 0) parts.push(`Travel: ${fmt(monthly.travelTotal, currency)}`);
  if (monthly.savingsTotal > 0) parts.push(`SIP/Investments: ${fmt(monthly.savingsTotal, currency)}`);
  if (parts.length > 0) {
    insights.push({
      type: 'info',
      title: 'Insurance, Bills & Protection',
      detail: `${parts.join(' · ')}. Groceries are ${monthly.grocerySharePercent}% (${fmt(monthly.groceryTotal, currency)}) of monthly expenses.`
    });
  }

  // 4. Future planned reserve
  if (future && future.count > 0) {
    insights.push({
      type: 'future',
      title: 'Future Planned Commitments',
      detail: `${future.count} upcoming item(s) total ${fmt(future.total, currency)} (${fmt(future.next7DaysTotal, currency)} due in next 7 days).`
    });
  }

  if (insights.length < 2) {
    insights.push({
      type: 'info',
      title: 'Daily & Weekly Snapshot',
      detail: `Today: ${fmt(daily.total, currency)} · This week: ${fmt(weekly.total, currency)} (avg ${fmt(weekly.dailyAverage, currency)}/day).`
    });
  }

  return insights.slice(0, 4);
}

function answerLocalQuestion(question, expenses, summary, settings, spendPlan = null) {
  const q = String(question || '').trim();
  const lower = q.toLowerCase();
  const currency = settings?.currency || '₹';

  if (!q) {
    return {
      mode: 'local-ai',
      reply: 'Ask me about salary, insurance, groceries, current bill, travel, or type "received salary 55000" / "health insurance 1850" to log!',
      drafts: []
    };
  }

  const looksLikeEntry = /\b(add|log|spent|paid|received|earned|credited|buy|bought|plan|upcoming)\b/.test(lower) || /\d/.test(lower);
  if (looksLikeEntry && !/\b(how much|what|total|show|compare|summary|save|advice|top|biggest)\b/.test(lower)) {
    const drafts = parseNaturalExpense(q, summary?.referenceDate || todayDateString());
    if (drafts.length > 0) {
      const summaryLines = drafts
        .map((d) => `• [${d.type.toUpperCase()}] ${d.title} (${d.category}, ${d.status}) — ${fmt(d.amount, currency)} on ${d.date}`)
        .join('\n');
      return {
        mode: 'local-ai',
        reply: `I parsed ${drafts.length} entry${drafts.length > 1 ? 's' : ''} ready to save:\n${summaryLines}`,
        drafts
      };
    }
  }

  const paid = expenses.filter((e) => e.status !== 'planned' && e.type !== 'income');
  const incomeList = expenses.filter((e) => e.type === 'income' || INCOME_CATEGORY_IDS.has(e.category));
  const planned = expenses.filter((e) => e.status === 'planned' && e.type !== 'income');

  if (/\b(plan|spend|account|available|allowance|daily limit|how should i)\b/.test(lower) && spendPlan) {
    return {
      mode: 'local-ai',
      reply: `Account Spend Plan (${spendPlan.accountName}): Total available ${fmt(spendPlan.totalAvailable, currency)} (Bank ${fmt(spendPlan.bankBalance, currency)} + Cash ${fmt(spendPlan.cashInHand, currency)}). Keep ${fmt(spendPlan.futureReserved, currency)} for upcoming bills & ${fmt(spendPlan.emergencyReserve, currency)} (${spendPlan.emergencyReservePercent}%) emergency reserve. Safe to spend: ${fmt(spendPlan.safeToSpend, currency)} total (${fmt(spendPlan.safeDailySpend, currency)}/day · ${fmt(spendPlan.safeWeeklySpend, currency)}/week). Suggested split: Groceries/Daily ${fmt(spendPlan.allocations[0].amount, currency)}, Bills/Travel ${fmt(spendPlan.allocations[1].amount, currency)}, Small/Misc ${fmt(spendPlan.allocations[2].amount, currency)}, Extra Savings ${fmt(spendPlan.allocations[3].amount, currency)}.`,
      drafts: []
    };
  }

  if (/\b(salary|income|net|balance|earn|paycheck)\b/.test(lower)) {
    return {
      mode: 'local-ai',
      reply: `Monthly Salary / Income is ${fmt(summary.monthly.incomeTotal, currency)} (${incomeList.length} income entries overall). After ${fmt(summary.monthly.total, currency)} in monthly expenses, your net balance left is ${fmt(summary.monthly.netBalance, currency)} (${summary.monthly.savingsRatePercent}% savings rate).`,
      drafts: []
    };
  }

  if (/\b(insurance|policy|premium|lic|mediclaim)\b/.test(lower)) {
    const insPaid = paid.filter((e) => INSURANCE_CATEGORY_IDS.has(e.category));
    const insPlanned = planned.filter((e) => INSURANCE_CATEGORY_IDS.has(e.category));
    const insSum = insPaid.reduce((acc, e) => roundMoney(acc + e.amount), 0);
    const insUpcoming = insPlanned.reduce((acc, e) => roundMoney(acc + e.amount), 0);
    return {
      mode: 'local-ai',
      reply: `Paid insurance premiums total ${fmt(summary.monthly.insuranceTotal, currency)} this month (${fmt(insSum, currency)} overall across ${insPaid.length} policy payments), plus ${fmt(insUpcoming, currency)} in upcoming planned insurance renewals.`,
      drafts: []
    };
  }

  if (/\b(emi|loan|sip|invest|saving)\b/.test(lower) && !/\b(how can i save|save money)\b/.test(lower)) {
    return {
      mode: 'local-ai',
      reply: `This month: Loans & EMIs ${fmt(summary.monthly.emiTotal || 0, currency)}, Investments & SIP ${fmt(summary.monthly.savingsTotal || 0, currency)}, Net Cash Balance ${fmt(summary.monthly.netBalance, currency)}.`,
      drafts: []
    };
  }

  if (/\b(future|planned|upcoming|next)\b/.test(lower)) {
    const listText = planned.slice(0, 4).map((e) => `${e.title} (${fmt(e.amount, currency)} on ${e.date})`).join(', ');
    return {
      mode: 'local-ai',
      reply: planned.length > 0
        ? `You have ${planned.length} future planned expense(s) totaling ${fmt(summary.future.total, currency)} (${fmt(summary.future.next7DaysTotal, currency)} within 7 days): ${listText}.`
        : 'You have no future planned expenses right now. You can add upcoming bills, insurance renewals, or trips under Future Planned!',
      drafts: []
    };
  }

  if (/\b(current|electricity|utility|utilities|bill)\b/.test(lower)) {
    const utilList = paid.filter((e) => e.category === 'utilities');
    const utilSum = utilList.reduce((acc, e) => roundMoney(acc + e.amount), 0);
    return {
      mode: 'local-ai',
      reply: `Current & utility bills total ${fmt(summary.monthly.utilitiesTotal, currency)} this month (${fmt(utilSum, currency)} across ${utilList.length} recorded bill(s) overall).`,
      drafts: []
    };
  }

  if (/\b(small|petty|tea|snack|micro)\b/.test(lower)) {
    const pettyList = paid.filter((e) => e.category === 'petty');
    const pettyAll = pettyList.reduce((acc, e) => roundMoney(acc + e.amount), 0);
    return {
      mode: 'local-ai',
      reply: `Small / petty expenses total ${fmt(summary.daily.pettyTotal, currency)} today, ${fmt(summary.weekly.pettyTotal, currency)} this week, and ${fmt(summary.monthly.pettyTotal, currency)} this month (${fmt(pettyAll, currency)} overall across ${pettyList.length} entries).`,
      drafts: []
    };
  }

  if (/\b(travel|commute|trip|fuel|cab|bus|metro)\b/.test(lower)) {
    const travelList = paid.filter((e) => e.category === 'travel');
    const travelAll = travelList.reduce((acc, e) => roundMoney(acc + e.amount), 0);
    return {
      mode: 'local-ai',
      reply: `Travel & commute spending is ${fmt(summary.monthly.travelTotal, currency)} this month (${fmt(travelAll, currency)} across ${travelList.length} paid entries).`,
      drafts: []
    };
  }

  if (/\b(grocer|vegetable|fruit|milk)\b/.test(lower)) {
    return {
      mode: 'local-ai',
      reply: `Groceries total ${fmt(summary.daily.groceryTotal, currency)} today, ${fmt(summary.weekly.groceryTotal, currency)} this week, and ${fmt(summary.monthly.groceryTotal, currency)} this month (${summary.monthly.grocerySharePercent}% of monthly spend).`,
      drafts: []
    };
  }

  if (/\b(save|saving|reduce|cut|advice|tip|budget)\b/.test(lower)) {
    const topCat = summary.monthly.byCategory.find((c) => c.total > 0);
    const smallSave = roundMoney((summary.monthly.pettyTotal || 0) * 0.25);
    const grocSave = roundMoney((summary.monthly.groceryTotal || 0) * 0.1);
    return {
      mode: 'local-ai',
      reply: `Savings suggestions: 1) Your highest monthly expense is ${topCat ? `${topCat.label} (${fmt(topCat.total, currency)})` : 'N/A'}. 2) Trimming 25% of small/petty expenses saves ${fmt(smallSave, currency)}/mo. 3) Optimizing grocery runs by 10% saves ${fmt(grocSave, currency)}/mo. Current net balance: ${fmt(summary.monthly.netBalance, currency)}.`,
      drafts: []
    };
  }

  if (/\b(top|biggest|highest|most)\b/.test(lower)) {
    const top = [...paid].sort((a, b) => b.amount - a.amount).slice(0, 3);
    if (top.length === 0) {
      return { mode: 'local-ai', reply: 'No paid expenses recorded yet.', drafts: [] };
    }
    const list = top.map((e, i) => `${i + 1}. ${e.title} (${fmt(e.amount, currency)})`).join(', ');
    return { mode: 'local-ai', reply: `Your top expenses are: ${list}.`, drafts: [] };
  }

  return {
    mode: 'local-ai',
    reply: `Cash flow for ${summary.referenceDate}: Monthly Salary/Income ${fmt(summary.monthly.incomeTotal, currency)}, Monthly Expenses ${fmt(summary.monthly.total, currency)} (Net ${fmt(summary.monthly.netBalance, currency)}). Today ${fmt(summary.daily.total, currency)}, This Week ${fmt(summary.weekly.total, currency)}, Insurance ${fmt(summary.monthly.insuranceTotal || 0, currency)}, Groceries ${fmt(summary.monthly.groceryTotal, currency)}, Future Planned ${fmt(summary.future.total, currency)}.`,
    drafts: []
  };
}

async function askGeminiIfConfigured(question, expenses, summary, settings) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const contextPayload = {
    currency: settings?.currency || '₹',
    budgets: settings?.budgets || {},
    summary: {
      referenceDate: summary.referenceDate,
      monthlyIncome: summary.monthly.incomeTotal,
      monthlyExpenses: summary.monthly.total,
      netBalance: summary.monthly.netBalance,
      savingsRatePercent: summary.monthly.savingsRatePercent,
      daily: summary.daily.total,
      weekly: summary.weekly.total,
      groceriesMonth: summary.monthly.groceryTotal,
      utilitiesMonth: summary.monthly.utilitiesTotal,
      insuranceMonth: summary.monthly.insuranceTotal,
      travelMonth: summary.monthly.travelTotal,
      smallPettyMonth: summary.monthly.pettyTotal,
      futureTotal: summary.future.total,
      topMonthlyCategories: summary.monthly.byCategory.filter((c) => c.total > 0).slice(0, 6)
    },
    recentEntries: expenses.slice(0, 15).map((e) => ({
      type: e.type || 'expense',
      title: e.title,
      category: e.category,
      amount: e.amount,
      date: e.date,
      status: e.status || 'paid'
    }))
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: `You are HomeLedger AI, a concise household finance, salary, insurance, and grocery advisor. Use only the provided JSON context. Keep answers under 4 sentences and cite exact amounts with the user's currency.\n\nContext:\n${JSON.stringify(contextPayload)}\n\nUser question: ${question}`
          }]
        }]
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return reply ? { mode: 'gemini-api', reply: reply.trim(), drafts: [] } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function assistWithExpenses(question, expenses, summary, settings, spendPlan = null) {
  const local = answerLocalQuestion(question, expenses, summary, settings, spendPlan);
  if (local.drafts && local.drafts.length > 0) {
    return local;
  }
  const geminiResult = await askGeminiIfConfigured(question, expenses, summary, settings);
  return geminiResult || local;
}

return {
  parseNaturalExpense,
  generateSmartInsights,
  answerLocalQuestion,
  assistWithExpenses
};
});
