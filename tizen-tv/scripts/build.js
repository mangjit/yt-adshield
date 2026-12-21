// Builds dist/userScript.js from src/userScript.js
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src', 'userScript.js');
const distDir = path.join(root, 'dist');
const dest = path.join(distDir, 'userScript.js');

fs.mkdirSync(distDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log('[BUILD] Copied src/userScript.js -> dist/userScript.js (' + fs.statSync(dest).size + ' bytes)');
