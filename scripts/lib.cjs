'use strict'
const fs = require('fs')
const path = require('path')

// 固定 6 类，新增需同步改 references/naming-conventions.md
const TYPES = ['需求', '方案', '对接', '改造', '排查', '复盘']
// 2026-11-11_11-30-34_对接_登录_登录态续期.md（同秒冲突在 _ 前追加 -02）
const NAME_RE = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})(?:-(\d{2}))?_(需求|方案|对接|改造|排查|复盘)_([^_]{2,12})_([^_]{2,40})\.md$/
// 上一版（含冒号版）：2026-11-11_11:30:34_对接_登录_登录态续期.md / 20261111-113034_对接_登录_登录态续期.md
const PREV_RE = /^(\d{8})-(\d{6})(?:-(\d{2}))?_(需求|方案|对接|改造|排查|复盘)_([^_]{2,12})_([^_]{2,40})\.md$/
const COLON_RE = /^(\d{4})-(\d{2})-(\d{2})_(\d{2}):(\d{2}):(\d{2})(?:-(\d{2}))?_(需求|方案|对接|改造|排查|复盘)_([^_]{2,12})_([^_]{2,40})\.md$/
// 更早的 14 位时间戳旧命名：20261111113034-登录-登录态续期.md（需 --json 映射）
const LEGACY_RE = /^(\d{14})-(.+)\.md$/
const ILLEGAL_RE = /[\s_/\\:#*?"<>|（）【】]/
const MONTH_RE = /^\d{4}-\d{2}$/
const pad = (n) => String(n).padStart(2, '0')

// 本地时区；禁用 toISOString()（UTC 会偏移 8 小时，破坏时间顺序）
function nowStamp(d = new Date()) {
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const time = `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
  return `${date}_${time}`
}

function parseName(file) {
  const base = path.basename(file)
  const m = base === 'INDEX.md' ? null : NAME_RE.exec(base)
  if (!m) return null
  const [, y, mo, d, h, mi, s, seq, type, module, topic] = m
  const date = `${y}-${mo}-${d}`
  return {
    base, date, time: `${h}:${mi}:${s}`, seq: seq || '', type, module, topic,
    stamp: `${date}_${h}-${mi}-${s}`,
    month: `${y}-${mo}`,
    at: new Date(+y, +mo - 1, +d, +h, +mi, +s)
  }
}

// 上一版文件名转新格式时间戳，返回 null 表示不匹配
function convertPrevName(file) {
  const base = path.basename(file)
  const colon = COLON_RE.exec(base)
  if (colon) {
    const [, y, mo, d, h, mi, s, seq, type, module, topic] = colon
    return { stamp: `${y}-${mo}-${d}_${h}-${mi}-${s}`, seq: seq || '', type, module, topic }
  }
  const m = PREV_RE.exec(base)
  if (!m) return null
  const [, date, time, seq, type, module, topic] = m
  return {
    stamp: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}_${time.slice(0, 2)}-${time.slice(2, 4)}-${time.slice(4, 6)}`,
    seq: seq || '', type, module, topic
  }
}

const buildName = ({ stamp, seq, type, module, topic }) =>
  `${stamp}${seq ? `-${seq}` : ''}_${type}_${module}_${topic}.md`

function checkSegment(label, value, min, max, errors) {
  const text = String(value || '')
  const hit = text.match(ILLEGAL_RE)
  if (hit) {
    errors.push(`--${label} 含非法字符「${hit[0] === ' ' ? '空格' : hit[0]}」：禁止空格、下划线、斜杠、冒号、全角括号`)
    return
  }
  if (!text) { errors.push(`缺少 --${label}`); return }
  const len = [...text].length
  if (len < min || len > max) errors.push(`--${label} 需 ${min}-${max} 字，当前 ${len} 字：${text}`)
}

function assertDir(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`归档目录不存在：${dir}（用 --dir 指定，或先在项目根创建 docs/）`)
  }
}

// 归档按月份子目录（docs/YYYY-MM/）存放，同时兼容根目录遗留文件
function listArchives(dir) {
  const entries = []
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = fs.statSync(full)
    if (stat.isDirectory() && MONTH_RE.test(name)) {
      for (const f of fs.readdirSync(full)) {
        if (!f.toLowerCase().endsWith('.md')) continue
        const info = parseName(f)
        if (info) entries.push({ file: f, rel: `${name}/${f}`, info })
      }
    } else if (stat.isFile() && name.toLowerCase().endsWith('.md')) {
      const info = parseName(name)
      if (info) entries.push({ file: name, rel: name, info })
    }
  }
  return entries.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
}

const indexPath = (dir) => path.join(dir, 'INDEX.md')

// 默认从当前目录向上找 docs/，避免在子目录里跑脚本时找不到归档目录
function resolveDir(raw) {
  if (raw) return path.resolve(String(raw))
  let cur = path.resolve(process.cwd())
  while (true) {
    const cand = path.join(cur, 'docs')
    if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) return cand
    const parent = path.dirname(cur)
    if (parent === cur) break
    cur = parent
  }
  return path.join(path.resolve(process.cwd()), 'docs')
}

// 同模块近期已有归档：用于归档前查重，命中应追加到已有文档而不是新建
function findSameModule(dir, moduleName, days = 14, now = new Date()) {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000
  return listArchives(dir)
    .filter(({ info }) => info.module === moduleName && info.at.getTime() >= cutoff)
    .reverse()
}

// 从已有 INDEX.md 恢复「文件名 -> 原文件名」，避免刷新索引丢失迁移记录
function readLegacyMap(dir) {
  const p = indexPath(dir)
  const map = new Map()
  if (!fs.existsSync(p)) return map
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    if (!line.startsWith('|')) continue
    const cells = line.split('|').map((c) => c.trim())
    if (cells.length < 7) continue
    const link = /^\[(.+?)\]\(.+?\)$/.exec(cells[5])
    if (link) map.set(link[1], cells[6] === '-' ? '' : cells[6])
  }
  return map
}

function buildIndexContent(dir, legacyMap = new Map()) {
  const rows = listArchives(dir).reverse().map(({ file, rel, info }) => {
    const hm = info.time.slice(0, 5)
    return `| ${info.date} ${hm} | ${info.type} | ${info.module} | ${info.topic} | [${file}](./${rel}) | ${legacyMap.get(file) || '-'} |`
  })
  return [
    '# 文档归档索引',
    '',
    '> 由 `docs-archive` 维护，按时间倒序。按月份存放于 `YYYY-MM/` 子目录，命名统一为 `YYYY-MM-DD_HH-MM-SS_类型_模块_主题.md`。',
    '',
    '| 时间 | 类型 | 模块 | 主题 | 文件 | 原文件名 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    ''
  ].join('\n')
}

function writeIndex(dir, legacyMap = new Map()) {
  const content = buildIndexContent(dir, legacyMap)
  fs.writeFileSync(indexPath(dir), content, 'utf8')
  return content.split('\n').filter((l) => l.startsWith('| 20')).length
}

module.exports = {
  TYPES, NAME_RE, PREV_RE, COLON_RE, LEGACY_RE, ILLEGAL_RE, MONTH_RE, nowStamp, parseName,
  convertPrevName, buildName, checkSegment, assertDir, listArchives, indexPath,
  findSameModule, readLegacyMap, buildIndexContent, writeIndex, resolveDir
}
