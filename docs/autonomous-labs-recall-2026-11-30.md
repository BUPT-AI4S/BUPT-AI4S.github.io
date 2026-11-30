# 自主实验室（autonomous-labs）大类重筛（2026-11-30）

## 这个类别在站点里的位置

`autonomous-labs` 是站点的 12 个研究大类之一（`static/js/papers-core.mjs` 的 `DISCIPLINES`），
和 `life-sciences`、`matter-sciences` 并列，不是主题标签。目录里以 `disciplines` 字段出现。

## 为什么只有 44 篇

`tools/clean_ai4s_metadata.classify` 给论文分大类，自主实验室只有三条正则：

```
autonomous laborator\w*   self-driving laborator\w*   robotic laborator\w*
```

缺点很直接：**只认单数、只认 "laboratory/laboratories"**。
「self-driving labs」「autonomous lab」「autonomous experimentation」「materials acceleration platform」
这些写法一个都命中不了，论文就落到了相邻大类（matter-sciences / engineering-sciences）。

## 这次怎么重筛

1. 对站内 48,983 篇用宽规则召回（self-driving lab(s)、autonomous lab/laboratory/experimentation、
   automated experiment(ation)、robotic lab/platform/synthesis、closed-loop ×{autonomous, synthesis,
   materials discovery}、materials acceleration platform、lab automation、high-throughput experimentation），
   去重后 **213 篇**，其中 184 篇当时不在该大类里。
2. 184 篇分两批逐条判定（读摘要），口径是「AI 决定实验 + 自动化硬件执行 + 结果回馈形成闭环」，
   含平台与架构、闭环组件（规划/表征/异常处理/调度）、数据集与评测、路线图与综述、
   真实平台上的闭环优化；排除自动驾驶/机器人导航/纯自动化/高通量无反馈/纯算法仿真。
3. 结果：**46 篇补入**。

第二轮：第一轮的宽规则只覆盖"自驱动/自主实验"的常见写法，对
「robotic AI chemist」「automated synthesis」「closed-loop optimization」这类表述仍有盲区。
于是对 613 篇"只含机器人/自动化/高通量线索、第一轮未召回"的论文再筛一遍，
补入 26 篇（如 *Automated synthesis of oxygen-producing catalysts from Martian meteorites
by a robotic AI chemist*、*LUMI-lab*、*Autonomous control of quantum-confined CsPbBr3
nanoplatelets*）。

两轮合计补 72 篇，`autonomous-labs` 44 → **116 篇**。

补标写入 `data/imported/ai4s-*.json` 的 `disciplines`（`data/discipline-corrections.json`
共 72 条），每条在
`metadataProvenance.disciplineCorrections` 里留了理由，清单见 `data/discipline-corrections.json`，
工具是 `tools/patch_disciplines.py`。

同时把 `classify` 的规则补成：

```
autonomous laborator(y|ies)   self[- ]driving laborator(y|ies)   robotic laborator(y|ies)
self[- ]driving lab(s)        autonomous lab(s)                  autonomous experiment(ation|s)
materials acceleration platform
```

规则只是初筛：在 116 篇已知答案上，新规则只能召回一部分，其余必须靠语义判定——两轮补充
里有相当比例的论文标题根本不含 autonomous/self-driving，所以每年新增数据仍要跑一次分类复核。

## 收录侧的漏（待确认，未改动数据）

评审判定为 exclude 的 94,013 条记录里，同样规则召回 65 条；判定后 23 条属于自主实验室，
其中 6 条看起来本应收录：

| 年 | 标题 | 说明 |
|---|---|---|
| 2026 | Discovery of tunable and soluble organic emitters for solid-state lasers with a self-driving laboratory | 自驱动平台闭环搜索 51 种发光寡聚物，证据最充分 |
| 2024 | Expert-level protocol translation for self-driving labs | 专家方案转译为机器可执行协议，闭环编排组件 |
| 2024 | Active Learning Surrogates for Integrating Electron Microscopy … in Autonomous Experiments | 主动学习选点驱动电镜测量 |
| 2024 | realSEUDO for real-time calcium imaging analysis | 实时钙成像推断驱动闭环光遗传实验 |
| 2024 | Optimizing the growth of aligned carbon nanotubes by literature mining and high-throughput experiments | 摘要缺失，证据最弱 |
| 2024 | Performance metrics to unleash the power of self-driving labs in chemistry and materials science | 更像观点/评测文章，按类型可能仍应排除 |

补收会改变纳入统计（51,230 → +N），需要单独确认，因此本轮只做大类补标。
