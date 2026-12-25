// Собирает файлы сайта в dist/ для Telegram
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist');
// Тот же расчёт для бота: там нужны ES-модули
fs.writeFileSync(path.join(root, 'tgcloud/lib/calc.js'), '// Собрано из calc.js командой npm run build. Правь calc.js.\nconst module = { exports: {} };\n' + fs.readFileSync(path.join(root, 'calc.js'), 'utf8') + 'export default module.exports;\n');
fs.rmSync(out, { recursive: true, force: true });
for (const f of ['index.html', 'style.css', 'calc.js', 'cloud.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'fonts', 'icons', 'media']) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
