#!/usr/bin/env node
'use strict'
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const lib = require('./lib.cjs')

// 14 位旧名 -> 新名三段。旧名无法自动断句，故默认空表，用 --json 传入映射：
// {
//   "20250101120000-登录-登录态续期.md": { "type": "对接", "module": "登录", "topic": "登录态续期" }
// }
const BUILTIN = {}

function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) { out._.push(a); continue }
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) out[key] = true
    else { out[key] = next; i++ }
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const dir = lib.resolveDir(args.dir)
const dryRun = Boolean(args['dry-run'])
try { lib.assertDir(dir) } catch (e) { console.error(`✗ ${e.message}`); process.exit(1) }

let mapping = { ...BUILTIN }
if (args.json) {
  const extra = JSON.parse(fs.readFileSync(path.resolve(String(args.json)), 'utf8'))
  mapping = { ...mapping, ...extra }
}

// 扫描根目录与月份子目录：月份目录内文件进月份目录，根目录文件按时间戳月份归档
const candidates = []
for (const name of fs.readdirSync(dir)) {
  const full = path.join(dir, name)
  const stat = fs.statSync(full)
  if (stat.isDirectory() && lib.MONTH_RE.test(name)) {
    for (const f of fs.readdirSync(full)) candidates.push({ base: f, from: `${name}/${f}` })
  } else if (stat.isFile()) {
    candidates.push({ base: name, from: name })
  }
}
const legacyFiles = candidates.filter(({ base }) => lib.LEGACY_RE.test(base) || lib.PREV_RE.test(base) || lib.COLON_RE.test(base))
if (!legacyFiles.length) {
  console.log('没有需要迁移的旧命名文件')
  process.exit(0)
}

const pairs = []
const unknown = []
for (const { base, from } of legacyFiles) {
  // 上一版命名（YYYYMMDD-HHMMSS、YYYY-MM-DD_HH:MM:SS）可直接转换，无需映射
  const prev = lib.convertPrevName(base)
  if (prev) {
    const target = lib.buildName({ ...prev })
    pairs.push({ from, to: `${prev.stamp.slice(0, 7)}/${target}` })
    continue
  }
  // 14 位旧命名需要三段映射
  const time = base.slice(0, 14)
  const meta = mapping[base]
  if (!meta) { unknown.push(base); continue }
  const stamp = `${time.slice(0, 4)}-${time.slice(4, 6)}-${time.slice(6, 8)}_${time.slice(8, 10)}-${time.slice(10, 12)}-${time.slice(12, 14)}`
  const target = lib.buildName({ stamp, seq: '', ...meta })
  const errors = []
  lib.checkSegment('module', meta.module, 2, 12, errors)
  lib.checkSegment('topic', meta.topic, 2, 40, errors)
  if (!lib.TYPES.includes(meta.type)) errors.push(`类型非法：${meta.type}`)
  if (errors.length) { console.error(`✗ ${base}\n  ${errors.join('；')}`); process.exitCode = 1; continue }
  // 迁移后按时间戳月份放入 YYYY-MM 子目录
  pairs.push({ from, to: `${stamp.slice(0, 7)}/${target}` })
}

for (const p of pairs) console.log(`${dryRun ? '[dry-run] ' : ''}${p.from}\n        -> ${p.to}`)
for (const base of unknown) console.warn(`! 无映射，跳过：${base}（用 --json 指定 type/module/topic）`)

if (unknown.length && !args['skip-unknown']) {
  console.error(`\n✗ ${unknown.length} 个文件缺少映射，未做任何改动。补 --json 后重试，或加 --skip-unknown 忽略。`)
  process.exit(1)
}
if (dryRun || !pairs.length) process.exit(process.exitCode || 0)

let moved = 0
for (const p of pairs) {
  const from = path.join(dir, p.from)
  const to = path.join(dir, p.to)
  if (fs.existsSync(to)) { console.error(`✗ 目标已存在，跳过：${p.to}`); process.exitCode = 1; continue }
  fs.mkdirSync(path.dirname(to), { recursive: true })
  try {
    execSync(`git mv "${p.from}" "${p.to}"`, { cwd: dir, stdio: 'ignore' })
  } catch (e) {
    fs.renameSync(from, to) // 未纳入 git 或非仓库时回退
  }
  moved++
}

const legacyMap = lib.readLegacyMap(dir)
for (const p of pairs) legacyMap.set(p.to, p.from)
const total = lib.writeIndex(dir, legacyMap)
console.log(`\n✓ 已迁移 ${moved} 篇，索引已更新（共 ${total} 篇）：${lib.indexPath(dir)}`)
process.exit(process.exitCode || 0)
