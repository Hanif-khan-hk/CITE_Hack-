// Builds the submission ZIP from committed files only:  node scripts/make-zip.js <TeamID>
// git archive never includes untracked/ignored files, so node_modules, .env, dist and PGlite data stay out.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sh = (cmd) => execSync(cmd, { cwd: root, encoding: 'utf8' }).trim();
const team = (process.argv[2] || '').trim();
if (!team) { console.error('Usage: node scripts/make-zip.js <TeamID>'); process.exit(1); }
const name = `${team}_UniversityChaos`;
const out = path.join(root, `${name}.zip`);

const warn = [];
if (sh('git status --porcelain --untracked-files=no')) warn.push('You have uncommitted changes: they will NOT be in the ZIP. Commit them first.');
const shots = sh('git ls-files screenshots').split('\n').filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
if (shots.length < 8) warn.push(`Only ${shots.length} screenshot(s) committed in screenshots/ (8+ required).`);
const tracked = sh('git ls-files');
const bad = tracked.split('\n').filter((f) => /(^|\/)\.env$|node_modules\/|(^|\/)dist\/|pgdata\//.test(f));
if (bad.length) { console.error('Refusing: these must not be committed:\n  ' + bad.join('\n  ')); process.exit(1); }
for (const need of ['backend/package.json', 'frontend/package.json', 'README.md', '.env.example', 'backend/scripts/loadtest.js', 'backend/src/seed.js']) {
  if (!tracked.split('\n').includes(need)) warn.push(`Missing required file: ${need}`);
}

if (fs.existsSync(out)) fs.unlinkSync(out);
sh(`git archive --format=zip --prefix=${name}/ -o "${out}" HEAD`);
const kb = Math.round(fs.statSync(out).size / 1024);
console.log(`Created ${path.basename(out)} (${kb} KB) from commit ${sh('git rev-parse --short HEAD')}, ${tracked.split('\n').length} files, ${shots.length} screenshots.`);
warn.forEach((w) => console.warn('WARNING: ' + w));
