#!/usr/bin/env node
'use strict'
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
try { lib.assertDir(dir) } catch (e) { console.error(`✗ ${e.message}`); process.exit(1) }

if (args['write-index']) {
  const total = lib.writeIndex(dir, lib.readLegacyMap(dir))
  console.log(`✓ 索引已刷新：${lib.indexPath(dir)}（共 ${total} 篇）`)
}

const moduleName = args.module ? String(args.module) : ''
const month = args.month ? String(args.month) : ''
const type = args.type ? String(args.type) : ''
const keyword = args.keyword ? String(args.keyword).toLowerCase() : ''
const limit = args.limit ? Number(args.limit) : 0

let list = lib.listArchives(dir).reverse()
if (moduleName) list = list.filter((x) => x.info.module === moduleName)
if (month) list = list.filter((x) => x.info.month === month)
if (type) list = list.filter((x) => x.info.type === type)
if (keyword) {
  list = list.filter((x) =>
    `${x.info.topic} ${x.info.module} ${x.file}`.toLowerCase().includes(keyword)
  )
}
if (limit > 0) list = list.slice(0, limit)

if (!list.length) {
  console.log('没有匹配的归档文档')
  process.exit(0)
}
for (const { rel, info } of list) {
  console.log(`${info.stamp} | ${info.type} | ${info.module} | ${info.topic} | ${rel}`)
}
console.log(`\n共 ${list.length} 篇`)
