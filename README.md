# AI Infra Atlas

面向 AI Infra 求职与系统学习的静态知识工作台：把公开面经、八股题库、系统设计资料、官方文档和经典论文，整理成可搜索、可练习、可追踪进度的知识图谱。

在线地址：<https://gjwu-zyx.github.io/ai-infra-atlas/>

## 内容

- 4 周、40 节完整知识讲义的学习路线，包含原理、公式、对比表、面试问答与易错点
- 8 个知识域：GPU/CUDA、性能与显存、分布式训练、推理引擎、量化压缩、平台调度、网络存储、系统设计
- 42 道闪卡：速答、展开要点、继续追问、易错点、速算公式与来源
- 181 份公开面经的关键词覆盖统计与 9 类团队的风格归纳
- 28 个已核验公开来源
- 全站 `Ctrl/⌘ + K` 搜索、随机抽题、本地进度、收藏、深浅色与移动端导航

## 数据口径

面经雷达的统计样本来自 `caomaolufei/AIInfraGuide` 的 `docs/interview` 目录，共 181 份 Markdown。关键词按“单份文档是否命中”统计，一份面经可同时命中多个主题，因此比例之和大于 100%。公司风格是基于公开面经的趋势性归纳，不代表任何公司的官方标准。

## 本地运行

需要 Node.js 24 或更高版本（数据校验脚本直接使用 Node 原生 TypeScript 类型擦除）。

```bash
npm ci
npm run lint:data
npm test
npm run dev
```

生产构建：

```bash
npm run build
npm run preview
```

## 部署

仓库推送到 `main` 后，`.github/workflows/deploy.yml` 会校验数据、构建并发布到 GitHub Pages。Vite 的 `base` 固定为 `/ai-infra-atlas/`，对应仓库地址：

`https://<username>.github.io/ai-infra-atlas/`

如在仓库设置中首次启用 Pages，请将 `Settings → Pages → Source` 设为 `GitHub Actions`。
