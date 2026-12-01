#!/usr/bin/env node
// 发版：同步所有版本号 → 提交 → 打 tag。推送 tag 后 GitHub Actions 会自动编译并上传到 Release。
//
//   npm run release -- patch          0.1.0 → 0.1.1
//   npm run release -- minor          0.1.0 → 0.2.0
//   npm run release -- 1.0.0          指定版本
//   npm run release -- patch --push   顺便推送到 GitHub
//
// 版本号的唯一来源是 package.json（tauri.conf.json 直接引用它），这里顺带同步 Cargo.toml / Cargo.lock。
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const push = args.includes('--push');
const bump = args.find((a) => !a.startsWith('--'));
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

if (!bump) fail('请指定版本：patch / minor / major / x.y.z');
if (sh('git status --porcelain')) fail('工作区有未提交的改动，请先提交或暂存。');

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const [major, minor, patch] = pkg.version.split('.').map(Number);
const next =
  bump === 'major' ? `${major + 1}.0.0`
  : bump === 'minor' ? `${major}.${minor + 1}.0`
  : bump === 'patch' ? `${major}.${minor}.${patch + 1}`
  : bump.replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(next)) fail(`版本号格式不对：${bump}（要求 x.y.z）`);
const tag = `v${next}`;
if (sh(`git tag -l ${tag}`)) fail(`tag ${tag} 已存在`);

const changelog = readFileSync('CHANGELOG.md', 'utf8');
if (!new RegExp(`^## ${tag.replace(/\./g, '\\.')}\\b`, 'm').test(changelog))
  fail(`CHANGELOG.md 里还没有 "## ${tag}" 这一节。它会作为更新说明显示给用户，请先写好。`);

/** 只替换第一处匹配，保持文件原有格式 */
const patchFile = (file, pattern, replace) => {
  const text = readFileSync(file, 'utf8');
  if (!pattern.test(text)) fail(`${file} 里找不到版本号`);
  writeFileSync(file, text.replace(pattern, replace));
};
const crate = readFileSync('src-tauri/Cargo.toml', 'utf8').match(/^name\s*=\s*"([^"]+)"/m)[1];

patchFile('package.json', /("version":\s*")[^"]+(")/, `$1${next}$2`);
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
lock.version = next;
lock.packages[''].version = next;
writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
patchFile('src-tauri/Cargo.toml', /^(version\s*=\s*")[^"]+(")/m, `$1${next}$2`);
patchFile('src-tauri/Cargo.lock', new RegExp(`(name = "${crate}"\\r?\\nversion = ")[^"]+(")`), `$1${next}$2`);

sh('git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock');
sh(`git commit -m "release: ${tag}"`);
sh(`git tag -a ${tag} -m ${tag}`);
console.log(`✔ ${pkg.version} → ${next}，已提交并打上 tag ${tag}`);

if (push) {
  sh('git push');
  sh(`git push origin ${tag}`);
  console.log('✔ 已推送。GitHub Actions 编译完成后，到 Releases 页面检查草稿并点「Publish release」。');
} else {
  console.log(`下一步：git push && git push origin ${tag}`);
}
