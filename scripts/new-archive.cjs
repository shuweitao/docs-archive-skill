#!/usr/bin/env node
'use strict'
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const lib = require('./lib.cjs')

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
const errors = []

const type = String(args.type || '')
const moduleName = String(args.module || '')
const topic = String(args.topic || '')
if (!lib.TYPES.includes(type)) errors.push(`--type 必须是 ${lib.TYPES.join('|')} 之一，当前：${type || '(空)'}`)
lib.checkSegment('module', moduleName, 2, 12, errors)
lib.checkSegment('topic', topic, 2, 40, errors)

const dir = lib.resolveDir(args.dir)
try { lib.assertDir(dir) } catch (e) { errors.push(e.message) }

const templatePath = path.join(__dirname, '..', 'assets', 'archive-template.md')
if (!fs.existsSync(templatePath)) errors.push(`模板缺失：${templatePath}`)

if (errors.length) {
  errors.forEach((e) => console.error(`✗ ${e}`))
  console.error('\n用法：node scripts/new-archive.cjs --type 对接 --module 登录 --topic 登录态续期 [--dir docs] [--dry-run] [--append 已有文件名] [--new]')
  process.exit(1)
}

const stamp = lib.nowStamp()
const sameModule = lib.findSameModule(dir, moduleName)

// --append 可传 文件名 / 月份/文件名 / 模块名；不传值则取同模块最新一篇
const resolveAppend = (raw) => {
  const list = lib.listArchives(dir)
  if (raw === true) {
    const hit = sameModule[0] || list[list.length - 1]
    return hit ? path.join(dir, hit.rel) : ''
  }
  const text = String(raw)
  const target = path.resolve(dir, text)
  if (fs.existsSync(target)) return target
  for (const { rel, info } of list) {
    if (rel === text || path.basename(rel) === text) return path.join(dir, rel)
  }
  const byModule = list.filter((x) => x.info.module === text)
  if (byModule.length) return path.join(dir, byModule[byModule.length - 1].rel)
  return ''
}
const appendTarget = args.append ? resolveAppend(args.append) : ''

// 一次会话只落一篇：同模块近期已有归档时默认拒绝新建，改为追加变更记录
if (!appendTarget && sameModule.length && !args.new) {
  console.error(`✗ 近 14 天已有同模块归档（${sameModule.length} 篇），请追加而不是新建：`)
  sameModule.slice(0, 5).forEach(({ rel }) => console.error(`  - ${rel}`))
  console.error('\n追加：node scripts/new-archive.cjs --append --type ... --module ... --topic ...')
  console.error('（--append 不带值自动取同模块最新一篇；也可传 月份/文件名 或 模块名）')
  console.error('确属独立新需求时再加 --new 强制新建。')
  process.exit(1)
}

if (appendTarget) {
  if (!fs.existsSync(appendTarget)) {
    console.error(`✗ 要追加的文档不存在：${appendTarget}`)
    process.exit(1)
  }
  const entry = `\n## 变更记录\n\n- ${stamp} ${type}：${topic}\n`
  const old = fs.readFileSync(appendTarget, 'utf8')
  const rel = path.relative(process.cwd(), appendTarget) || appendTarget
  if (args['dry-run']) {
    console.log(`[dry-run] 将追加到：${rel}`)
    console.log(`[dry-run] 追加内容：${entry.trim()}`)
    process.exit(0)
  }
  const hasLog = /^## 变更记录\s*$/m.test(old)
  fs.writeFileSync(appendTarget, hasLog ? old.trimEnd() + `\n- ${stamp} ${type}：${topic}\n` : old.trimEnd() + entry, 'utf8')
  const legacyMap = lib.readLegacyMap(dir)
  const total = lib.writeIndex(dir, legacyMap)
  console.log(`✓ 已追加变更记录：${rel}`)
  console.log(`✓ 索引已刷新（共 ${total} 篇）`)
  console.log('下一步：跑 node scripts/check-archive.cjs ' + rel)
  process.exit(0)
}

// 按月份子目录归档：docs/YYYY-MM/
const monthDir = path.join(dir, stamp.slice(0, 7))

// 时间戳定长 19 字符（YYYY-MM-DD_HH-MM-SS，Windows 兼容），同秒冲突追加 -02/-03，保证前缀仍可排序
let seq = ''
let name = lib.buildName({ stamp, seq, type, module: moduleName, topic })
if (fs.existsSync(path.join(monthDir, name))) {
  for (let i = 2; i < 100; i++) {
    const s = String(i).padStart(2, '0')
    const candidate = lib.buildName({ stamp, seq: s, type, module: moduleName, topic })
    if (!fs.existsSync(path.join(monthDir, candidate))) { seq = s; name = candidate; break }
  }
}

const dest = path.join(monthDir, name)
const allowOverwrite = Boolean(args.force && args['i-know'])
if (fs.existsSync(dest) && !allowOverwrite) {
  console.error(`✗ 目标已存在：${name}\n  不覆盖；确需覆盖请同时传 --force --i-know`)
  process.exit(1)
}

const title = String(args.title || `${moduleName}：${topic}`)
let branch = '-'
try {
  branch = execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
} catch (e) { branch = '-' }

const fill = (text) => text
  .split('{{TITLE}}').join(title)
  .split('{{STAMP}}').join(stamp + (seq ? `-${seq}` : ''))
  .split('{{TYPE}}').join(type)
  .split('{{MODULE}}').join(moduleName)
  .split('{{TOPIC}}').join(topic)
  .split('{{BRANCH}}').join(branch)

const content = fill(fs.readFileSync(templatePath, 'utf8'))
const rel = path.relative(process.cwd(), dest) || dest

if (args['dry-run']) {
  console.log(`[dry-run] 将创建：${rel}`)
  console.log(`[dry-run] 标题：${title}`)
  console.log(`[dry-run] 类型=${type} 模块=${moduleName} 主题=${topic} 分支=${branch}`)
  process.exit(0)
}

fs.mkdirSync(monthDir, { recursive: true })
fs.writeFileSync(dest, content, 'utf8')
const legacyMap = lib.readLegacyMap(dir)
const total = lib.writeIndex(dir, legacyMap)
console.log(`✓ 已创建：${rel}`)
console.log(`✓ 索引已更新：${path.relative(process.cwd(), lib.indexPath(dir))}（共 ${total} 篇）`)
console.log('下一步：按 assets/archive-template.md 补全正文，再跑 node scripts/check-archive.cjs ' + rel)
