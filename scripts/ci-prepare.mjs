#!/usr/bin/env node
// GitHub Actions 发版前的准备（只在 CI 里运行）：
//   1. 校验 tag 与各处版本号一致，避免发出"版本号没改"的安装包（客户端会认为没有更新）
//   2. 把更新检查地址写成当前仓库，仓库改名 / 换账号都不用改代码
//   3. 从 CHANGELOG.md 取出这个版本的说明，作为 Release 正文和客户端里显示的更新说明
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const { GITHUB_REF_NAME: tag, GITHUB_REPOSITORY: repo, GITHUB_OUTPUT: output } = process.env;
const fail = (msg) => {
  console.error(`::error::${msg}`);
  process.exit(1);
};

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const cargo = readFileSync('src-tauri/Cargo.toml', 'utf8').match(/^version\s*=\s*"([^"]+)"/m)[1];
if (tag !== `v${version}`) fail(`tag ${tag} 与 package.json 的版本 ${version} 不一致，请用 npm run release 发版`);
if (cargo !== version) fail(`Cargo.toml 的版本 ${cargo} 与 package.json 的 ${version} 不一致`);

const confPath = 'src-tauri/tauri.conf.json';
const conf = JSON.parse(readFileSync(confPath, 'utf8'));
conf.plugins.updater.endpoints = [`https://github.com/${repo}/releases/latest/download/latest.json`];
writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');
console.log(`更新地址：${conf.plugins.updater.endpoints[0]}`);

const changelog = readFileSync('CHANGELOG.md', 'utf8');
const start = changelog.search(new RegExp(`^## ${tag.replace(/\./g, '\\.')}\\b`, 'm'));
if (start < 0) fail(`CHANGELOG.md 里没有 "## ${tag}" 这一节`);
const rest = changelog.slice(start).split(/\r?\n/).slice(1).join('\n');
const end = rest.search(/^## /m);
const notes = (end < 0 ? rest : rest.slice(0, end)).trim();
appendFileSync(output, `notes<<__NOTES__\n${notes}\n__NOTES__\n`);
console.log(`更新说明：\n${notes}`);
