# 目录加载与标签词表调整（2026-11-30）

## 一、目录改为按年份分片

合并 2025/2026 精筛后，`data/papers-index.json` 从 15.7 MB 涨到 36.5 MB（gzip 7.5 MB），
论文详情页和 PDF 阅读器每次都要先下完它才能显示一篇论文。

改动：

| 文件 | 内容 | 体积 |
| --- | --- | --- |
| `data/papers-index.json` | 清单：词表、译文、分片路径、条数 | 0.9 MB（gzip 0.30 MB） |
| `data/papers-catalog-2026.json` | 19,983 条 | 13.0 MB（gzip 2.75 MB） |
| `data/papers-catalog-2025.json` | 12,987 条 | 8.2 MB（gzip 1.74 MB） |
| `data/papers-catalog-2024.json` | 16,013 条 | 10.3 MB（gzip 2.20 MB） |

前端行为：

- 列表页先读清单，再按年份倒序拉分片，**每到一个分片就重绘一次**，2026 年先出结果；
  选了年份筛选时，该年份的分片排在最前。
- 摘要分片仍按年懒加载；搜索时改为**每年加载完就重绘**，不再等三年摘要全部到齐。
- 详情页直接读 `data/papers-built/<id>.json`，不再依赖整份目录；
  相关论文改为滚动到该区域时（IntersectionObserver，提前 800px）再拉当年分片。

顺带去掉目录里每条记录的 `dataUrl`（可由 id 推出），少 3 MB。

## 二、词表缺口：评审标签被静默丢弃

`build_paper_index` 把评审的 `sourceAi4sTags`（中文规范标签）映射成站内 tag id，
映射不上就跳过。站内词表 `data/paper-tags.yml` 只有 6 条核心标签，主要靠
`data/keyword-tag-vocabulary.json`（3,080 条，从论文关键词生成）兜底，评审用的
1,334 条规范标签里只有 210 条能对上。

结果：107,205 条标签赋值里 **67,613 条被丢弃**（含 44,813 条领域标签），
1,118 条标签在站内根本不存在——包括 `自主实验室`、`科学评测`、`遥感影像分析`。

处理：

- `tools/merge_review_tags.py` 把评审词表并入 `data/paper-tags.yml`：新增 1,099 条，
  18 条与既有英文名同名（如 `Transformer 架构` / `Transformer模型`）改为加别名，
  7 条领域标签（`AI 用于…`）跳过，因为站点已用 `disciplines` 表达领域。
- 词表总量 4,179 条；目录里 `tagVocabulary` 只保留 id、中英文名与别名，定义留在 yml。
- 只带领域标签的 11,068 篇改从关键词落标签，避免主题列空白（无标签论文 10,977 → 9,505）。
- 结果：目录里真正用到 2,441 条标签，`科学评测` 1,075 篇、`遥感影像分析` 940 篇、`自主实验室` 52 篇。

## 三、自主实验室标签偏少的两个原因

1. **站点看不到**（已修）：词表缺 `自主实验室`，44 篇已打标签的论文在站上标签数为 0。
2. **评审侧用得少**：纳入 51,230 篇里只有 44 篇被打上该标签（0.86‰），
   且高度依赖评审人——2026 年 Blueblue1101 17 篇、dinglijun 7 篇，其余评审人多为 0；
   2025 年全年级只有 5 篇。

补充核查：标题或摘要明确出现 self-driving lab / autonomous laboratory /
autonomous experimentation 的 61 篇里，45 篇没有该标签。逐篇看过摘要后，
对 8 篇明确描述「设计→执行→表征→反馈」闭环的论文补标（`tools/patch_review_tags.py`
+ `data/review-tag-corrections.json`）；综述、数据集、仅提出优化算法而无实验闭环的保持原判。
