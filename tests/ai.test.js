'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseNaturalExpense,
  generateSmartInsights,
  answerLocalQuestion
} = require('../lib/aiEngine');
const { summarizeExpenses } = require('../lib/calculator');

test('parseNaturalExpense parses current bill, small multi-expenses, itemized groceries, and future travel', () => {
  const bill = parseNaturalExpense('paid current bill 1850 today', '2026-12-09');
  assert.equal(bill.length, 1);
  assert.equal(bill[0].category, 'utilities');
  assert.equal(bill[0].amount, 1850);
  assert.equal(bill[0].status, 'paid');

  const smalls = parseNaturalExpense('tea 20 and auto 40', '2026-12-09');
  assert.equal(smalls.length, 2);
  assert.equal(smalls[0].category, 'petty');
  assert.equal(smalls[0].amount, 20);
  assert.equal(smalls[1].category, 'travel');
  assert.equal(smalls[1].amount, 40);

  const groc = parseNaturalExpense('groceries milk 65 rice 220 tomatoes 40', '2026-12-09');
  assert.equal(groc.length, 1);
  assert.equal(groc[0].category, 'groceries');
  assert.equal(groc[0].amount, 325);
  assert.equal(groc[0].items.length, 3);

  const futureTrip = parseNaturalExpense('travel train ticket 1200 tomorrow future', '2026-12-09');
  assert.equal(futureTrip.length, 1);
  assert.equal(futureTrip[0].category, 'travel');
  assert.equal(futureTrip[0].status, 'planned');
  assert.equal(futureTrip[0].date, '2026-12-10');

  const salary = parseNaturalExpense('received salary 60000 monthly', '2026-12-09');
  assert.equal(salary.length, 1);
  assert.equal(salary[0].type, 'income');
  assert.equal(salary[0].category, 'salary');
  assert.equal(salary[0].amount, 60000);

  const insurance = parseNaturalExpense('paid health insurance 1850', '2026-12-09');
  assert.equal(insurance.length, 1);
  assert.equal(insurance[0].type, 'expense');
  assert.equal(insurance[0].category, 'insurance_health');
  assert.equal(insurance[0].amount, 1850);

  const vehicleIns = parseNaturalExpense('paid bike insurance 2400', '2026-12-09');
  assert.equal(vehicleIns[0].category, 'insurance_vehicle');

  const onlineShop = parseNaturalExpense('amazon headphones 1499', '2026-12-09');
  assert.equal(onlineShop[0].category, 'online_shopping');
  assert.equal(onlineShop[0].amount, 1499);
});

test('generateSmartInsights and answerLocalQuestion report petty, travel, utilities, and future data', () => {
  const expenses = [
    { id: '1', title: 'Tea', category: 'petty', date: '2026-12-09', amount: 50, status: 'paid' },
    { id: '2', title: 'Current Bill', category: 'utilities', date: '2026-12-08', amount: 1800, status: 'paid' },
    { id: '3', title: 'Metro', category: 'travel', date: '2026-12-09', amount: 120, status: 'paid' },
    { id: '4', title: 'Holiday Trip', category: 'travel', date: '2026-12-14', amount: 4000, status: 'planned' }
  ];
  const summary = summarizeExpenses(expenses, '2026-12-09', {
    daily: 1000,
    weekly: 5000,
    monthly: 20000,
    grocery: 6000
  });

  const insights = generateSmartInsights(expenses, summary, '₹');
  assert.ok(insights.length >= 2);

  const futureReply = answerLocalQuestion('What are my future planned expenses?', expenses, summary, { currency: '₹' });
  assert.match(futureReply.reply, /4,000\.00/);

  const pettyReply = answerLocalQuestion('How much did I spend on small expenses?', expenses, summary, { currency: '₹' });
  assert.match(pettyReply.reply, /50\.00/);

  const travelReply = answerLocalQuestion('What is my travel spend?', expenses, summary, { currency: '₹' });
  assert.match(travelReply.reply, /120\.00/);
});
