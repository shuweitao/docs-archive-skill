#!/usr/bin/env node
'use strict'
const fs = require('fs')
const path = require('path')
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
const dir = lib.resolveDir(args.dir)
const explicit = args._.map((f) => path.resolve(f))
const FUTURE_TOLERANCE = 5 * 60 * 1000
const MTIME_DRIFT = 30 * 24 * 60 * 60 * 1000
// 只认模板自身占位符，避免把代码里的 {{ item.x }} 误判为未替换
const PLACEHOLDERS = ['{{TITLE}}', '{{STAMP}}', '{{TYPE}}', '{{MODULE}}', '{{TOPIC}}', '{{BRANCH}}']

let targets = []
if (explicit.length) targets = explicit
else {
  try { lib.assertDir(dir) } catch (e) { console.error(`✗ ${e.message}`); process.exit(1) }
  targets = []
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = fs.statSync(full)
    if (stat.isDirectory() && lib.MONTH_RE.test(name)) {
      targets.push(...fs.readdirSync(full).filter((f) => f.toLowerCase().endsWith('.md')).map((f) => path.join(full, f)))
    } else if (stat.isFile() && name.toLowerCase().endsWith('.md')) {
      targets.push(full)
    }
  }
}

const results = []
const archives = []

for (const file of targets) {
  const base = path.basename(file)
  if (base === 'INDEX.md') { results.push({ level: 'SKIP', file: base, msg: '索引文件本身不校验' }); continue }
  const info = lib.parseName(base)
  if (!info) {
    if (lib.PREV_RE.test(base)) results.push({ level: 'FAIL', file: base, msg: '上一版命名未迁移（YYYYMMDD-HHMMSS），跑 rename-legacy.cjs 转成新格式' })
    else if (lib.COLON_RE.test(base)) results.push({ level: 'FAIL', file: base, msg: '含冒号的旧时间格式，跑 rename-legacy.cjs 转为 YYYY-MM-DD_HH-MM-SS' })
    else if (lib.LEGACY_RE.test(base)) results.push({ level: 'FAIL', file: base, msg: '旧命名未迁移，应为 YYYY-MM-DD_HH-MM-SS_类型_模块_主题.md' })
    else results.push({ level: 'SKIP', file: base, msg: '非归档文档（如提示词、外部指南），不参与校验' })
    continue
  }
  archives.push(info)

  const fails = []
  const warns = []
  if (!fs.existsSync(file)) { fails.push('文件不存在'); }
  else {
    const text = fs.readFileSync(file, 'utf8')
    const stat = fs.statSync(file)
    if (text.trim().length < 50) fails.push('内容过短（<50 字符），疑似空骨架')
    if (!/^#\s+\S/m.test(text)) fails.push('缺少一级标题')
    if (!/^#{1,3}[^\n]*结论/m.test(text)) fails.push('缺少「结论」章节')
    if (!/^#{1,3}[^\n]*验证/m.test(text)) fails.push('缺少「验证」章节')
    // 剔除代码块与行内代码后再比对，避免文档描述占位符本身被误判
    const prose = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
    const left = PLACEHOLDERS.filter((p) => prose.includes(p))
    if (left.length) fails.push(`存在未替换的模板占位符：${left.join('、')}`)
    if (info.at.getTime() - Date.now() > FUTURE_TOLERANCE) fails.push(`时间戳晚于当前时间：${info.stamp}`)
    if (stat.mtimeMs - info.at.getTime() > MTIME_DRIFT) warns.push(`时间戳比文件修改时间早 ${MTIME_DRIFT / 86400000} 天以上，疑似手改名`)
    // 月份目录一致性：文件应位于与其时间戳一致的 YYYY-MM 子目录（根目录遗留不报错）
    const parent = path.basename(path.dirname(file))
    if (lib.MONTH_RE.test(parent) && parent !== info.month) {
      fails.push(`月份目录不一致：位于 ${parent}/，时间戳属于 ${info.month}/`)
    }
  }

  if (fails.length) results.push({ level: 'FAIL', file: base, msg: fails.join('；') })
  else if (warns.length) results.push({ level: 'WARN', file: base, msg: warns.join('；') })
  else results.push({ level: 'PASS', file: base, msg: `${info.stamp} ${info.type}/${info.module}/${info.topic}` })
}

// 时间顺序：文件名升序必须与时间戳升序一致（前缀定长的前提校验）
archives.sort((a, b) => (a.base < b.base ? -1 : a.base > b.base ? 1 : 0))
let orderOk = true
for (let i = 1; i < archives.length; i++) {
  if (archives[i].stamp < archives[i - 1].stamp) {
    orderOk = false
    results.push({ level: 'FAIL', file: archives[i].base, msg: `时间回退：晚于它的文件 ${archives[i - 1].base} 时间更早` })
  }
}
const seqDup = archives.filter((a) => a.seq).map((a) => a.base)
if (seqDup.length) results.push({ level: 'WARN', file: '-', msg: `存在同秒序号文件：${seqDup.join('、')}（正常，说明同秒内多次归档）` })
if (archives.length) results.push({ level: orderOk ? 'PASS' : 'FAIL', file: '-', msg: `文件名字典序 = 时间顺序（${archives.length} 篇）` })

// 索引是否与当前归档一致；--fix 时自动刷新 INDEX.md
if (!explicit.length) {
  const expected = lib.buildIndexContent(dir, lib.readLegacyMap(dir))
  const actual = fs.existsSync(lib.indexPath(dir)) ? fs.readFileSync(lib.indexPath(dir), 'utf8') : ''
  if (expected !== actual) {
    if (args.fix) {
      lib.writeIndex(dir, lib.readLegacyMap(dir))
      results.push({ level: 'PASS', file: '-', msg: 'INDEX.md 已刷新' })
    } else {
      results.push({ level: 'FAIL', file: 'INDEX.md', msg: '索引与归档不一致，跑 check-archive.cjs --fix 或 list-archives.cjs --write-index 刷新' })
    }
  } else {
    results.push({ level: 'PASS', file: 'INDEX.md', msg: '索引与归档一致' })
  }
}

for (const r of results) console.log(`${r.level.padEnd(4)} ${r.file}  ${r.msg}`)

const count = (lv) => results.filter((r) => r.level === lv).length
console.log(`\n${count('PASS')} 通过 / ${count('FAIL')} 失败 / ${count('WARN')} 告警 / ${count('SKIP')} 跳过`)
process.exit(count('FAIL') ? 1 : 0)
