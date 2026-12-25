# docs-archive

Turn AI coding sessions into a searchable, time-ordered docs tree.

把一次 AI 会话的结论落成可检索的文档：**文件名即时间轴**，四段命名一眼看懂「什么时候、哪类、哪个模块、什么事」，索引自动维护。

零依赖，只需 Node.js ≥ 16。

```bash
node scripts/new-archive.cjs --type 对接 --module 用户中心 --topic 登录态续期接口
# docs/2026-11/2026-11-11_14:55:03_对接_用户中心_登录态续期接口.md
```

## 为什么

AI 会话产出的方案、接口对接、排查结论大多是「一次性文档」：随手命名、随手存放，一周后既找不到也看不懂。

常见命名的问题：

| 命名 | 问题 |
| --- | --- |
| `20261111113034-用户中心-前后端对齐.md` | 14 位时间戳不可读，看不出文档类型，模块与主题黏在一起 |
| `接口修改记录.md` | 没有时间、没有模块，`ls` 出来一片混乱 |
| `docs/2026-11-11_用户中心修改.md` | 定长不一致导致排序错乱，`修改` 是空词 |

`docs-archive` 用一个固定格式解决三件事：**排序**（字典序 = 时间序）、**辨识**（不看内容就知道是什么）、**校验**（脚本兜住手写错误）。

## 命名规则

```
docs/YYYY-MM/YYYY-MM-DD_HH:MM:SS_类型_模块_主题.md
     └ 月份目录 ┘└── 定长 19 字 ──┘ └类型┘ └─模块─┘ └─── 主题 ───┘
```

正则：

```regex
^(\d{4})-(\d{2})-(\d{2})_(\d{2}):(\d{2}):(\d{2})(?:-(\d{2}))?_(需求|方案|对接|改造|排查|复盘)_([^_]{2,12})_([^_]{2,40})\.md$
```

| 段 | 规则 |
| --- | --- |
| 月份目录 | `YYYY-MM`，取归档时间戳的年月，脚本自动创建；`check-archive` 校验文件所在月份与时间戳一致 |
| 时间 | 本地时区，`YYYY-MM-DD_HH:MM:SS`，**定长 19 字符**，保证字典序 = 时间序 |
| 类型 | 固定 6 类，2 字：`需求` `方案` `对接` `改造` `排查` `复盘` |
| 模块 | 2–12 字，业务模块短名 |
| 主题 | 2–40 字，具体改动点，禁止「记录」「修改」「相关」等空词 |

类型判别标准：

| 类型 | 用于 |
| --- | --- |
| 需求 | 只写要什么，不含实现 |
| 方案 | 动手前的设计、选型、备选对比 |
| 对接 | 接口契约、前后端字段对齐 |
| 改造 | 已有页面/模块的重构实现 |
| 排查 | 问题定位到根因 |
| 复盘 | 事后经验沉淀 |

日期与时间之间、时间与类型之间用 `_`，日期内用 `-`、时间内用 `:`；模块和主题内部允许 `-`（如 `规则中心V3.10`）。同秒多篇追加 `-02`、`-03`，序号在 `_` 之前，前缀仍定长。

> 注意：`: ` 是 Windows 文件名保留字符，Windows 上无法创建带 `:` 的文件；Windows 环境需改用分支/容器或替换为 `-`。

## 快速开始

### 方式一：装成 Agent 技能（推荐）

```bash
git clone https://github.com/shuweitao/docs-archive-skill ~/.codebuddy/skills/docs-archive
```

目标目录名必须是 `docs-archive`，与 `SKILL.md` 的 `name` 保持一致。装好后**新开一个会话**即可触发：提到「记录已归档」「归档文档」「把这次改动记下来」时，Agent 会按 `SKILL.md` 的 7 步工作流执行，你不用手敲脚本。

### 方式二：当命令行工具直接用

```bash
git clone https://github.com/shuweitao/docs-archive-skill ~/.local/share/docs-archive
cd <your-project>

# 生成骨架，默认写入 ./docs/YYYY-MM/
node ~/.local/share/docs-archive/scripts/new-archive.cjs \
  --type 对接 --module 用户中心 --topic 登录态续期接口
# docs/2026-11/2026-11-11_14:55:03_对接_用户中心_登录态续期接口.md

# 补全正文后校验
node ~/.local/share/docs-archive/scripts/check-archive.cjs \
  docs/2026-11/2026-11-11_14:55:03_对接_用户中心_登录态续期接口.md
```

零依赖，不用 `npm install`，不需要 `package.json`。

## 命令行参考

下文命令里的 `scripts/xxx.cjs` 指仓库根目录下的脚本；不在仓库根目录执行时换成实际克隆路径即可。三个脚本都支持 `--dry-run`，先看动作再落盘。

### new-archive.cjs

```bash
node scripts/new-archive.cjs --type <类型> --module <模块> --topic <主题> \
  [--dir docs] [--title "自定义标题"] [--dry-run] [--force --i-know]
node scripts/new-archive.cjs --append [文件名|月份/文件名|模块名] --type <类型> --module <模块> --topic <主题>
node scripts/new-archive.cjs --new --type <类型> --module <模块> --topic <主题>
```

| 参数 | 说明 |
| --- | --- |
| `--type` | 必填，6 类枚举之一，非法值直接退出 |
| `--module` / `--topic` | 必填，长度与字符集校验 |
| `--dir` | 输出目录，默认从当前目录向上自动定位 `docs/`；**目录不存在时报错，不静默创建** |
| `--title` | 覆盖一级标题，默认 `<模块>：<主题>` |
| `--dry-run` | 只打印将创建的路径，不落盘 |
| `--force --i-know` | 允许覆盖同名文件，必须两个参数同时给 |
| `--append [值]` | 不新建文件，在已有文档追加「变更记录」；不带值时自动取同模块最新一篇，也可传 `月份/文件名`、文件名或模块名 |
| `--new` | 近 14 天同模块已有归档时仍强制新建 |

同秒冲突自动追加 `-02` 序号，默认永不覆盖；生成后自动更新 `docs/INDEX.md`。

**去重合并**：新建前会检查近 14 天同模块归档，命中时默认拒绝新建并列出候选文件，提示改用 `--append`（同一需求的零碎小改应追加而非新建；确属独立新需求再加 `--new`）。

### check-archive.cjs

```bash
node scripts/check-archive.cjs                    # 校验 ./docs 下全部（含月份子目录）
node scripts/check-archive.cjs docs/xxx.md        # 指定文件
node scripts/check-archive.cjs --dir some/docs    # 指定目录
node scripts/check-archive.cjs --fix              # 索引与归档不一致时自动刷新 INDEX.md
```

逐文件输出 `PASS` / `FAIL` / `WARN` / `SKIP`，并额外校验「文件名字典序 = 时间顺序」与「INDEX.md 与归档一致」。有 FAIL 时退出码为 1，适合挂进 CI 或 pre-commit。

| 检查项 | 级别 |
| --- | --- |
| 文件名符合四段正则 | FAIL |
| 非 `docs-archive` 归档命名（如 `提示词.md`）→ 跳过 | SKIP |
| 内容 ≥ 50 字符（粗筛空文件，骨架仍需人工补全） | FAIL |
| 存在一级标题 | FAIL |
| 含「结论」章节 | FAIL |
| 含「验证」章节 | FAIL |
| 无未替换的 `{{TITLE}}` 类占位符 | FAIL |
| 时间戳不晚于当前时间 | FAIL |
| 文件所在 `YYYY-MM/` 与时间戳月份一致 | FAIL |
| 时间戳早于文件 mtime 30 天以上（疑似手改名） | WARN |
| 目录内字典序 = 时间序 | FAIL |
| `INDEX.md` 与当前归档一致（`--fix` 可刷新） | FAIL |

### list-archives.cjs

```bash
node scripts/list-archives.cjs                          # 全部（时间倒序）
node scripts/list-archives.cjs --module 干部花名册       # 按模块
node scripts/list-archives.cjs --month 2026-11 --type 改造
node scripts/list-archives.cjs --keyword 登录 --limit 5
node scripts/list-archives.cjs --write-index            # 同时刷新 INDEX.md
```

### rename-legacy.cjs

```bash
node scripts/rename-legacy.cjs --dry-run          # 先看映射
node scripts/rename-legacy.cjs                    # 执行（git mv 保留历史）
node scripts/rename-legacy.cjs --json mapping.json
```

把旧格式 `YYYYMMDDHHMMSS-模块-主题.md` 以及上一版 `YYYYMMDD-HHMMSS_类型_模块_主题.md` 迁移到新命名：

- 只重排字段，**保留原时间戳**，因此排序不变；上一版命名（`YYYYMMDD-HHMMSS`）可直接转换，无需映射
- 按时间戳年月放入 `YYYY-MM/` 子目录
- 已纳入 git 时用 `git mv`，否则回退 `fs.renameSync`
- 旧名无法自动断句，用 `--json` 补映射：

```json
{
  "20250101120000-用户中心-登录态续期.md": {
    "type": "对接",
    "module": "用户中心",
    "topic": "登录态续期"
  }
}
```

缺映射默认拒绝执行（`--skip-unknown` 可跳过未映射文件），避免半途改名留下混合状态。

## 作为 Agent Skill 使用

目录结构符合 CodeBuddy / Claude 的 skill 约定，`SKILL.md` 内含 frontmatter 与 7 步工作流：

1. 判断本次会话是否有可复述的结论与具体改动，没有就拒绝归档，不生成空骨架
2. 选定类型与模块
3. `new-archive.cjs` 生成文件（同模块近 14 天已有归档时用 `--append`）或 `list-archives.cjs` 查已有文档
4. 按 `assets/archive-template.md` 补全正文
5. `check-archive.cjs` 校验，直到 0 失败（索引不一致用 `--fix`）
6. 发现旧命名时用 `rename-legacy.cjs` 迁移
7. 汇报绝对路径 + 一句话摘要，不主动 `git add`

不绑定具体 Agent 产品：`{baseDir}` 只是技能加载时注入的资源根目录，换成别的 harness 时把脚本路径写死也一样能跑。

## 文档骨架

```markdown
# <模块>：<主题>

- 时间：YYYY-MM-DD_HH:MM:SS
- 类型：<类型>　模块：<模块>　主题：<主题>
- 分支：<git 分支>

## 一、结论
## 二、需求 / 契约
## 三、改动清单
## 四、验证
## 五、待办 / 风险
```

写作硬性要求：结论章写清**当前状态**（已完成 / 部分完成 / 未验证）；改动清单带文件路径与行号；「验证」章只写真实执行过的命令与结果，未跑必须写明原因；不贴大段 diff。

## 设计取舍

几个看起来奇怪但踩过坑的决定：

- **禁用 `toISOString()`**：它返回 UTC，会让时间戳整体偏移 8 小时，直接破坏时间顺序。脚本用本地时间手工拼 `padStart(2, '0')`。
- **脚本后缀 `.cjs`**：项目 `package.json` 若含 `"type": "module"`，同目录的 `.js` 会被当 ESM 执行，`require` 直接报错。`.cjs` 强制 CommonJS，与所在项目无关。
- **时间戳定长**：`2026-11-11_11:30:34` 固定 19 字符，任何区域设置下字典序都等于时间序；14 位连写既不可读也没有额外好处。
- **占位符只认模板的 6 个**：早期用 `{{\S+}}` 匹配，会把文档正文里的 Vue 插值 `{{ item.tagName }}` 误判为未替换。
- **mtime 偏差阈值放到 30 天**：文档持续迭代时 mtime 必然比时间戳新，阈值太小会天天告警。
- **按月份分子目录存放**：归档先按 `YYYY-MM/` 分目录，解决文件一多难翻的问题；月份取自文件名时间戳，`check-archive` 校验两者一致。
- **同模块近期查重 + `--append`**：同一需求的零碎小改默认拒绝新建，改为向已有文档追加「变更记录」，避免一天产出四五篇碎片文档。

## 目录结构

```
docs-archive/
├── SKILL.md                       技能入口：触发条件 + 7 步工作流
├── README.md
├── scripts/
│   ├── lib.cjs                    命名解析、本地时间戳、月份目录扫描、INDEX 读写（共用）
│   ├── new-archive.cjs            生成文件名与骨架；--append 追加变更记录
│   ├── check-archive.cjs          命名 / 章节 / 排序 / 时间合理性 / 月份目录 / 索引一致性校验
│   ├── list-archives.cjs          按模块、月份、类型、关键词检索归档
│   └── rename-legacy.cjs          旧命名批量迁移
├── references/
│   ├── naming-conventions.md      命名规则、类型判别、反例
│   └── doc-structure.md           章节骨架与写作要求
└── assets/
    └── archive-template.md        新建文档模板
```

## 兼容性

- Node.js ≥ 16（用到 `fs.rmSync`、可选链），无第三方依赖，无 `package.json`
- 文件名含中文；`rename-legacy.cjs` 的 `git mv` 分支在 Windows 上需 git 可用，否则自动回退 `fs.renameSync`
- 文件名含 `:`，**Windows 文件系统不支持**该字符，Windows 环境无法检出/创建；如需 Windows 使用，请将时间分隔符改为 `-`
- 时区按运行机器的本地时区，多机器协作时建议统一时区或直接用 CI 生成

## License

MIT
