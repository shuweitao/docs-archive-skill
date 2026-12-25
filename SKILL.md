---
name: docs-archive
description: 将会话产出的需求、方案、接口对接与页面改造记录归档到项目 docs/YYYY-MM/ 目录，按 YYYY-MM-DD_HH:MM:SS_类型_模块_主题.md 命名并校验时间顺序、章节完整与去重（同模块近期已有归档时追加「变更记录」），同时维护 docs/INDEX.md。当用户提出「记录已归档」「归档文档」「把这次改动记下来」「写个交接记录」，或一次会话产出了方案、对接、排查、改造文档需要保存时使用。
---

# 会话文档归档

## 概述

把一次会话的结论落成可检索的文档：按月份分目录存放、定长时间戳保证时间轴，四段命名保证不看内容也能判断「什么时候、哪类、哪个模块、什么事」，并自动维护索引。

## 何时使用

- 用户明确要求归档、留痕、写交接记录
- 会话产出了需求分析、方案设计、接口对接、问题排查、页面改造的结论
- **不适用**：纯问答、无代码无结论的讨论、临时草稿（此类直接说明不归档，不要硬凑文档）

## 工作流

### 1. 判断产出

确认存在「可复述的结论 + 具体改动或契约」。没有就先追问，不要生成空骨架。

### 2. 选定类型与模块

类型只能取 `需求 | 方案 | 对接 | 改造 | 排查 | 复盘`，判别标准见 `references/naming-conventions.md`。模块用业务短名（如「用户中心」），主题写具体改动点（如「登录态续期接口」），禁止「记录」「修改」「相关」。

### 3. 生成文件

```bash
node {baseDir}/scripts/new-archive.cjs --type 对接 --module 用户中心 --topic 登录态续期接口
```

- 默认写入当前项目 `docs/YYYY-MM/`（按归档时间所在月份建子目录，不存在自动创建）；脚本会从当前目录向上自动定位 `docs/`，也可用 `--dir` 显式指定
- **一次会话只归档一篇**：同模块近 14 天已有归档时脚本会拒绝新建并列出候选文件；小改、补丁、样式微调一律用 `--append` 在原文追加「变更记录」，不新建文件。`--append` 不带值时自动取同模块最新一篇，也可传 `月份/文件名`、文件名或模块名；确属独立新需求再加 `--new` 强制新建
- `--dry-run` 先看路径；同秒冲突自动 `-02`，默认不覆盖（覆盖需 `--force --i-know`）
- 生成后自动追加 `docs/INDEX.md`

### 3.1 查看已有归档

```bash
node {baseDir}/scripts/list-archives.cjs                          # 全部（时间倒序）
node {baseDir}/scripts/list-archives.cjs --module 干部花名册       # 按模块
node {baseDir}/scripts/list-archives.cjs --month 2026-11 --type 改造
node {baseDir}/scripts/list-archives.cjs --keyword 登录 --limit 5
node {baseDir}/scripts/list-archives.cjs --write-index            # 同时刷新 INDEX.md
```

### 4. 填写正文

按 `assets/archive-template.md` 补全，章节骨架与写作要求见 `references/doc-structure.md`。硬性要求：

- 第一章「结论」写清当前状态：已完成 / 部分完成 / 未验证
- 改动清单带文件路径，关键逻辑带行号
- 「验证」只写真实执行过的命令与结果；未跑要写明原因
- 不贴大段 diff

### 5. 校验

```bash
node {baseDir}/scripts/check-archive.cjs <刚生成的文件>
```

失败常见原因：类型非法、主题含空格、缺「结论」或「验证」章节、占位符 `{{...}}` 未替换、时间戳晚于当前时间、月份目录与时间戳不一致、`INDEX.md` 与归档不一致（跑 `check-archive.cjs --fix` 刷新索引）。修完复跑，直到 0 失败。

### 6. 迁移旧命名（仅首次或发现 14 位时间戳文件时）

```bash
node {baseDir}/scripts/rename-legacy.cjs --dry-run   # 看映射
node {baseDir}/scripts/rename-legacy.cjs             # 执行，git mv 保留历史
```

无法自动断句的旧文件用 `--json mapping.json` 补 `{ "旧文件名": { "type": "对接", "module": "x", "topic": "y" } }`。迁移后自动放入时间戳对应的 `YYYY-MM/` 子目录。

### 7. 汇报

输出归档文件的绝对路径 + 一句话摘要；不要重复文档全文。是否 `git add` 仅按用户明确要求执行。

## 命名速查

```
docs/YYYY-MM/YYYY-MM-DD_HH:MM:SS_类型_模块_主题.md
     └ 月份目录 ┘└── 定长 19 字 ──┘ └类型┘ └─模块─┘ └─── 主题 ───┘
```

- 按归档时间所在月份放入 `docs/YYYY-MM/` 子目录；`ls docs/` 先看到月份，再看到时间轴
- 分隔符只用 `_`；模块与主题内禁止 `_`、空格、`/ \ : # （）`
- 同秒多篇：`2026-11-11_11:30:34-02_对接_...`

## 资源

- `scripts/lib.cjs`：命名解析、时间戳、月份目录扫描、索引读写（被各脚本共用）
- `scripts/new-archive.cjs`：生成文件名与骨架；`--append` 追加变更记录
- `scripts/check-archive.cjs`：命名 / 章节 / 排序 / 时间合理性 / 月份目录 / 索引一致性校验；`--fix` 刷新索引
- `scripts/list-archives.cjs`：按模块、月份、类型、关键词检索归档
- `scripts/rename-legacy.cjs`：旧命名批量迁移（迁移后进 `YYYY-MM/`）
- `references/naming-conventions.md`：命名规则、类型判别、反例
- `references/doc-structure.md`：4 类文档章节骨架与写作要求
- `assets/archive-template.md`：新建文档模板

## 禁止

- 编造未执行的验证结果
- 归档时修改业务代码
- 未经用户要求提交 git
- 用「记录」类泛词充当类型或主题
