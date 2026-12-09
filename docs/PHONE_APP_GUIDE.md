# Using HomeLedger Directly on Your Phone (No Server Needed)

HomeLedger runs **100% on your phone** using an on-device phone database (`homeledger-phone-db` in IndexedDB with `localStorage` fallback). You do **not** need any cloud server or laptop running.

## Option 1: Install as an Android App (`.apk`) via GitHub Actions
Like **Sri Vinayaga Finance**, pushing to `main` runs **GitHub Actions → CI & Android APK** (`.github/workflows/ci.yml`), which runs all tests and builds your Android app automatically:
1. Open your GitHub repository → **Actions** → latest **CI & Android APK** run.
2. Download the **`homeledger-android-apk`** artifact (`app-debug.apk`).
3. Copy `app-debug.apk` to your Android phone and tap it to install (allow **Install unknown apps** if Android prompts).
4. Open **HomeLedger** on your phone:
   - Shows **Phone database ready**.
   - Stores all household expenses, salary, insurance, budgets, bank/UPI settings, PIN/fingerprint lock, and automatic daily backups directly on your phone.
   - **UPI Quick Pay** launches GPay, PhonePe, Paytm, or any UPI app directly.

## Option 2: Offline Phone Web Bundle (Zero Server)
GitHub Actions also builds the static offline bundle in the **`homeledger-offline-phone-web`** artifact (`npm run build` → `dist/`).
- You can drop `dist/` onto any static HTTPS host or open it directly on mobile — HomeLedger auto-activates **Phone database ready** mode (`window.__HOMELEDGER_PHONE_ACTIVE__ = true`) and saves everything inside the phone's `homeledger-phone-db` IndexedDB storage.

## Option 3: Local PC App + Optional Home Wi-Fi Sharing
- Double-click `Start HomeLedger.bat` (or `Install Desktop Shortcut.bat`) to run HomeLedger as a standalone Windows desktop app storing data locally in `data/expenses.json`.
- Double-click `Start Shared WiFi Server.bat` to open HomeLedger on your phone over your local home Wi-Fi network without the internet.

## Backups & Moving Data Between Phone and PC
1. On either device, open **Backup & Restore** → **Create Backup Now** or **Download Full Backup (.json)**.
2. Copy the `.json` backup file to your phone or PC and click **Restore from File** (or paste JSON).
3. Both the offline phone database and the Windows app use the exact same backup format.
