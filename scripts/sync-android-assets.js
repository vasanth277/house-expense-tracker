'use strict';

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const libDir = path.join(rootDir, 'lib');
const targetDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'public');

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

if (fs.existsSync(targetDir)) {
  fs.rmSync(targetDir, { recursive: true, force: true });
}
copyRecursive(publicDir, targetDir);

const vendorDir = path.join(targetDir, 'vendor');
fs.mkdirSync(vendorDir, { recursive: true });
fs.copyFileSync(path.join(libDir, 'calculator.js'), path.join(vendorDir, 'calculator.js'));
fs.copyFileSync(path.join(libDir, 'aiEngine.js'), path.join(vendorDir, 'aiEngine.js'));

const iconSrc = path.join(publicDir, 'icons', 'icon-192.png');
const mipmapDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxhdpi');
if (fs.existsSync(iconSrc)) {
  fs.mkdirSync(mipmapDir, { recursive: true });
  fs.copyFileSync(iconSrc, path.join(mipmapDir, 'ic_launcher.png'));
}

console.log('Synced web & offline engine assets to android/app/src/main/assets/public');
