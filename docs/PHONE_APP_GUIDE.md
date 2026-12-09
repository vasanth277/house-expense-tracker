# Using HomeLedger Directly on Your Phone (No Laptop Server Needed)

HomeLedger runs **100% standalone on your Android phone** with its own on-device storage, offline AI Smart Entry, Separate Category Boxes (Household, Travel, Insurances, Shopping), Salary & Savings, UPI QR & Direct App Launching (GPay / PhonePe / Paytm), and Phone Fingerprint Lock.

## Option 1: Install as an Android App (`.apk`)
1. Open your GitHub repository (`https://github.com/vasanth277/house-expense-tracker`) -> **Actions** -> latest **CI & Android APK** run -> download **`homeledger-android-apk`** (`app-debug.apk`).
2. Copy `app-debug.apk` to your Android phone and tap to install (allow **Install unknown apps** if prompted).
3. Open **HomeLedger** on your phone. Everything works offline with zero server needed!
   - Clicking **Pay via UPI** / **GPay** / **PhonePe** / **Paytm** launches your installed UPI app directly!
   - Enable **Phone Fingerprint / Biometric Lock** or **Security PIN** in **Settings & Security**.

## Option 2: Wi-Fi / LAN Mode (Share with Family Phones)
Double-click `Start Shared WiFi Server.bat` on your Windows laptop and open the printed `http://<laptop-ip>:3456` address from any phone on the same Wi-Fi.

## Option 3: Free HTTPS Phone PWA (GitHub Pages or Render)
- **GitHub Pages (Free HTTPS)**: Enable **Settings -> Pages -> Source: GitHub Actions** once on `https://github.com/vasanth277/house-expense-tracker/settings/pages` and your phone app goes live at `https://vasanth277.github.io/house-expense-tracker/` (auto-switches to offline on-device mode).
- **Render Cloud Server (`render.yaml`)**: Use the **Deploy to Render** button in `README.md` (Singapore region + `/var/data` persistent disk) for shared server sync across devices, then tap **Install app** / **Add to Home Screen**.

## Moving Data Between Laptop and Phone
- Use **💾 Backup** -> **⬇ Download Latest (.json)** on one device, transfer the `.json` file, and use **💾 Backup** -> **⬆ Restore from File (.json)** on the other device.
