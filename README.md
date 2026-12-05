# owesome-skills

一个包含多个 [Agent Skills](https://agentskills.io) 的技能集合。

## 技能列表

| Skill | 描述 |
|-------|------|
| [write-skills](skills/write-skills/) | 创建符合规范的 Agent Skills (SKILL.md)。当用户要求创建 skill、写 SKILL.md、封装工作流时使用 |
| [chrome-bookmarks](skills/chrome-bookmarks/) | 整理 Chrome 书签到分类文件夹。当用户要求清理、整理、分类、导入导出 Chrome 书签时使用 |
| [fetching-ai-news](skills/fetching-ai-news/) | 抓取 AI 新闻与 vibe-coding 新闻，生成摘要，并可通过 Telegram 发送。当用户要求抓取 AI 新闻、汇总近期头条、生成 digest 或发送到 Telegram 时使用 |
| [write-to-docusaurus](skills/write-to-docusaurus/) | 将 Markdown 文章写入 Docusaurus 项目的正确位置，支持中英文国际化。当用户要求添加文档、创建 MDX 文件、组织双语内容时使用 |
| [package-dsh-plugin-tgz](skills/package-dsh-plugin-tgz/) | 用 pack-plugin.cmd 将 DSH 插件打成离线可安装的 .tgz。当用户要求打包/离线打包插件、生成离线 tgz、内联运行时依赖时使用 |
| [publishing-npm-package](skills/publishing-npm-package/) | 发布 npm 包并核验真的上了 registry：作用域命名、版本号、GitHub OIDC 可信发布、暂存发布兜底。当用户要求发布 npm 包、配发布流水线，或遇到 E404/EOTP/E403/安全密钥验证时使用 |

## 安装使用

```bash
npx skills add Halcyon666/write-skills --skill write-skills
npx skills add Halcyon666/write-skills --skill chrome-bookmarks
npx skills add Halcyon666/write-skills --skill fetching-ai-news
npx skills add Halcyon666/write-skills --skill write-to-docusaurus
npx skills add Halcyon666/write-skills --skill publishing-npm-package

# 或查看所有可用 skills
npx skills add Halcyon666/write-skills --list
npx skills add Halcyon666/owesome-skills --skill write-skills
npx skills add Halcyon666/owesome-skills --skill chrome-bookmarks
npx skills add Halcyon666/owesome-skills --skill fetching-ai-news
npx skills add Halcyon666/owesome-skills --skill publishing-npm-package

# 或查看所有可用 skills
npx skills add Halcyon666/owesome-skills --list
```

## 项目结构

```
owesome-skills/
├── skills/
│   ├── write-skills/
│   │   ├── SKILL.md
│   │   ├── README.md
│   │   └── README.zh.md
│   ├── chrome-bookmarks/
│   │   ├── SKILL.md
│   │   └── references/
│   ├── fetching-ai-news/
│   │   ├── SKILL.md
│   │   └── references/
│   ├── write-to-docusaurus/
│   │   └── SKILL.md
│   ├── package-dsh-plugin-tgz/
│   │   ├── SKILL.md
│   │   ├── references/
│   │   └── scripts/
│   └── publishing-npm-package/
│       ├── SKILL.md
│       ├── references/
│       └── scripts/
└── README.md
```

## 添加新 Skill

参考 [write-skills](skills/write-skills/) 技能来创建符合规范的 Agent Skill。

## 相关资源

- [Agent Skills Specification](https://agentskills.io/specification)
- [skills.sh Directory](https://skills.sh)
