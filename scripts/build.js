// Собирает файлы сайта в dist/ для Telegram
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true });
for (const f of ['index.html', 'style.css', 'calc.js', 'cloud.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'fonts', 'icons']) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
