'use strict';

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const libDir = path.join(rootDir, 'lib');
const distDir = path.join(rootDir, 'dist');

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

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true, force: true });
}
copyRecursive(publicDir, distDir);

const vendorDir = path.join(distDir, 'vendor');
fs.mkdirSync(vendorDir, { recursive: true });
fs.copyFileSync(path.join(libDir, 'calculator.js'), path.join(vendorDir, 'calculator.js'));
fs.copyFileSync(path.join(libDir, 'aiEngine.js'), path.join(vendorDir, 'aiEngine.js'));

console.log('Built static offline phone bundle into dist/');
