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

const dir = path.resolve(String(args.dir || path.join(process.cwd(), 'docs')))
try { lib.assertDir(dir) } catch (e) { errors.push(e.message) }

const templatePath = path.join(__dirname, '..', 'assets', 'archive-template.md')
if (!fs.existsSync(templatePath)) errors.push(`模板缺失：${templatePath}`)

if (errors.length) {
  errors.forEach((e) => console.error(`✗ ${e}`))
  console.error('\n用法：node scripts/new-archive.cjs --type 对接 --module 用户中心 --topic 登录态续期接口 [--dir docs] [--dry-run]')
  process.exit(1)
}

// 时间戳定长 16 字符，同秒冲突追加 -02/-03，保证前缀仍可排序
const stamp = lib.nowStamp()
let seq = ''
let name = lib.buildName({ stamp, seq, type, module: moduleName, topic })
if (fs.existsSync(path.join(dir, name))) {
  for (let i = 2; i < 100; i++) {
    const s = String(i).padStart(2, '0')
    const candidate = lib.buildName({ stamp, seq: s, type, module: moduleName, topic })
    if (!fs.existsSync(path.join(dir, candidate))) { seq = s; name = candidate; break }
  }
}

const dest = path.join(dir, name)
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

fs.writeFileSync(dest, content, 'utf8')
const legacyMap = lib.readLegacyMap(dir)
const total = lib.writeIndex(dir, legacyMap)
console.log(`✓ 已创建：${rel}`)
console.log(`✓ 索引已更新：${path.relative(process.cwd(), lib.indexPath(dir))}（共 ${total} 篇）`)
console.log('下一步：按 assets/archive-template.md 补全正文，再跑 node scripts/check-archive.cjs ' + rel)
