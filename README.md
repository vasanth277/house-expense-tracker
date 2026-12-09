# HomeLedger — House Expense, Grocery, Salary, Insurance & AI Planner

A zero-dependency Node.js web application for managing household cash flow: daily, weekly, and monthly expenses, itemized grocery bills, salary/income tracking, insurance premiums, current/utility bills, travel, small petty expenses, future planned expenses, interactive charts, and AI-assisted natural-language entry & insights.

## Features

- **Sri Vinayaga Finance-Inspired Workspace**: Deep-forest emerald & gold/lime sidebar navigation, mobile bottom navigation bar, PWA manifest, and bilingual **English / தமிழ் (Tamil)** language switcher.
- **Daily, Weekly & Monthly Calculations**: Real-time totals, daily averages, month-end projections, and configurable budget progress bars.
- **Salary & Net Cash Flow**: Track Monthly Salary, Freelance, Bonus, and Refunds vs. total expenses to monitor net balance left and savings rate.
- **Itemized Grocery Bill Calculator**: Add line items (`qty × unitPrice`), quick-add grocery chips, and expand itemized breakdowns in the ledger.
- **Comprehensive Household Categories**: Groceries, Daily Household, Small / Petty, Current Bill & Utilities, Travel & Commute, Rent & Maintenance, Insurance & Premiums, Loans & EMIs, Investments & SIP, Dining, Health, Education, Shopping, Entertainment, Gifts & Festivals, and Future Planned.
- **Future Planned Expenses**: Track upcoming bills, insurance renewals, and trips separately from paid spend, with 1-click **Mark Paid**.
- **Charts & Analytics**: Custom SVG Spending Trend bar chart and Category Pie Chart.
- **AI Smart Entry & Insights**: Parse natural-language entries (e.g. `"current bill 1850"`, `"tea 20 and auto 40"`, `"received salary 55000"`, `"health insurance 1850"`) and ask questions about your spending. Works offline out of the box and supports `GEMINI_API_KEY` (`gemini-2.5-flash`) when configured.
- **Verified Backup, Restore & CSV Export**: Atomic file storage in `data/expenses.json`, snapshot backups in `data/backups/`, JSON restore, and RFC-4180 CSV export.

## Getting Started (Local Windows App)

Double-click **`Start HomeLedger.bat`** on Windows to launch HomeLedger in a standalone desktop app window (or double-click **`Install Desktop Shortcut.bat`** to add a `HomeLedger App` shortcut to your Desktop). Or run:

```bash
node server.js
```

Open `http://127.0.0.1:3456` in Chrome or Edge and click **Install HomeLedger** in the address bar (or **📲 Install as App** in the sidebar) to install it as a native-style PWA.

## Phone App Deployment via GitHub Actions (No Server Needed)

1. Push to `main` on GitHub — **Actions → CI & Android APK** (`.github/workflows/ci.yml`) automatically runs all tests, builds the static offline bundle (`homeledger-offline-phone-web`), and builds the Android APK (`homeledger-android-apk`).
2. Download `app-debug.apk` from the **CI & Android APK** workflow run and install it directly on your Android phone.
3. All records, budgets, UPI & bank settings, PIN/fingerprint lock, and automatic daily backups live **on your phone** in the `homeledger-phone-db` database (IndexedDB + `localStorage` fallback), with zero external server required. See [`docs/PHONE_APP_GUIDE.md`](docs/PHONE_APP_GUIDE.md) for details.

## Running Tests

```bash
node --test tests/*.test.js
```
