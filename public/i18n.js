(function () {
  'use strict';

  const TRANSLATIONS = {
    en: {
      brandCaption: 'SMART HOUSEHOLD FINANCE VAULT',
      selectLanguage: 'Select language',
      workspace: 'WORKSPACE',
      navOverview: 'Overview',
      navAccount: 'Account & Spend Plan',
      navHousehold: 'Household Expenses',
      navTravel: 'Travel Expenses',
      navInsurances: 'Insurances',
      navShopping: 'Shopping Expenses',
      navSalary: 'Salary & Income',
      navFuture: 'Future Planned',
      navReports: 'Reports & Charts',
      navAi: 'AI Assistant',
      navSettings: 'Settings & Backup',
      mobileHome: 'Home',
      mobileHousehold: 'House',
      mobileTravel: 'Travel',
      mobileInsurance: 'Insure',
      mobileSalary: 'Salary',
      mobileSettings: 'Settings',
      serverOnline: 'Local Data Active',
      sidebarNote: 'Salary, groceries, bills, insurance & receipts in one place.',
      eyebrow: 'VITTANEST · PRIVATE FINANCE VAULT v2.0',
      pageTitle: 'Household Finance Overview',
      pageSubtitle: 'Track daily, weekly & monthly expenses, itemized groceries, salary, current bills, insurance, travel, and future plans.',
      addSalary: '+ Add Salary',
      groceryBill: '+ Grocery Bill',
      addExpense: '+ Add Expense',
      payUpiBtn: 'Pay via UPI',
      exportCsv: 'Export CSV',
      budgetsBtn: 'Budgets & Backup',
      backupBtn: 'Backup & Restore',
      kpiSalary: 'Monthly Salary & Net',
      kpiDaily: 'Daily Expense',
      kpiWeekly: 'Weekly Expense',
      kpiMonthly: 'Monthly Expense',
      kpiGrocery: 'Monthly Groceries',
      kpiFuture: 'Future Planned',
      quickTitle: 'Quick Small Expense, Bill & Insurance',
      quickSubtitle: 'Log small cash items, current bill, insurance, travel, EMI, or salary',
      aiQuickTitle: '✨ AI Smart Entry',
      tabDaily: 'Daily',
      tabWeekly: 'Weekly',
      tabMonthly: 'Monthly',
      tabIncome: 'Salary & Income',
      tabFuture: 'Future Planned',
      tabAll: 'All Entries',
      ledgerTitle: 'Transaction Ledger',
      spendPlanTitle: 'Available Account Balance & Smart Spend Plan',
      lockAppBtn: 'Lock Workspace'
    },
    ta: {
      brandCaption: 'குடும்ப நிதி மேலாண்மை',
      selectLanguage: 'மொழியைத் தேர்ந்தெடுக்கவும்',
      workspace: 'பணியிடம்',
      navOverview: 'முகப்பு',
      navAccount: 'கணக்கு & செலவு திட்டம்',
      navHousehold: 'வீட்டு செலவுகள்',
      navTravel: 'பயண செலவுகள்',
      navInsurances: 'காப்பீடுகள்',
      navShopping: 'ஷாப்பிங் செலவுகள்',
      navSalary: 'சம்பளம் & வருமானம்',
      navFuture: 'எதிர்கால திட்டம்',
      navReports: 'அறிக்கைகள் & வரைபடம்',
      navAi: 'AI உதவியாளர்',
      navSettings: 'அமைப்புகள் & காப்பு',
      mobileHome: 'முகப்பு',
      mobileHousehold: 'வீடு',
      mobileTravel: 'பயணம்',
      mobileInsurance: 'காப்பீடு',
      mobileSalary: 'சம்பளம்',
      mobileSettings: 'அமைப்பு',
      serverOnline: 'உள்ளூர் தரவு செயல்பாட்டில்',
      sidebarNote: 'சம்பளம், மளிகை, பில்கள், காப்பீடு மற்றும் செலவுகள் அனைத்தும் ஒரே இடத்தில்.',
      eyebrow: 'VITTANEST · குடும்ப நிதி பாதுகாப்பு v2.0',
      pageTitle: 'குடும்ப வரவு செலவு சுருக்கம்',
      pageSubtitle: 'தினசரி, வாராந்திர & மாதாந்திர செலவுகள், மளிகை பட்டியல், சம்பளம், மின் கட்டணம், காப்பீடு, பயணம் மற்றும் எதிர்கால திட்டங்கள்.',
      addSalary: '+ சம்பளம் சேர்க்க',
      groceryBill: '+ மளிகை பில்',
      addExpense: '+ செலவு சேர்க்க',
      payUpiBtn: 'UPI மூலம் செலுத்து',
      exportCsv: 'CSV ஏற்றுமதி',
      budgetsBtn: 'பட்ஜெட் & காப்பு',
      backupBtn: 'காப்பு & மீட்டெடு',
      kpiSalary: 'மாத சம்பளம் & இருப்பு',
      kpiDaily: 'இன்றைய செலவு',
      kpiWeekly: 'வார செலவு',
      kpiMonthly: 'மாத செலவு',
      kpiGrocery: 'மாத மளிகை',
      kpiFuture: 'எதிர்கால திட்டம்',
      quickTitle: 'விரைவு சிறு செலவு, பில் & காப்பீடு',
      quickSubtitle: 'சிறிய செலவுகள், மின் கட்டணம், காப்பீடு, பயணம் அல்லது சம்பளம் சேர்க்க',
      aiQuickTitle: '✨ AI விரைவு பதிவு',
      tabDaily: 'தினசரி',
      tabWeekly: 'வாராந்திரம்',
      tabMonthly: 'மாதாந்திரம்',
      tabIncome: 'சம்பளம் & வருமானம்',
      tabFuture: 'எதிர்கால திட்டம்',
      tabAll: 'அனைத்து பதிவுகள்',
      ledgerTitle: 'வரவு செலவு பட்டியல்',
      spendPlanTitle: 'கணக்கு இருப்பு & ஸ்மார்ட் செலவு திட்டம்',
      lockAppBtn: 'பூட்டுக (Lock)'
    }
  };

  window.HomeLedgerI18n = {
    getLanguage() {
      return localStorage.getItem('hl-language') || 'en';
    },
    setLanguage(lang) {
      const safe = TRANSLATIONS[lang] ? lang : 'en';
      localStorage.setItem('hl-language', safe);
      this.apply(safe);
      return safe;
    },
    apply(lang) {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        if (dict[key]) {
          el.textContent = dict[key];
        }
      });
    }
  };
})();
