# 主题召回候选数（关键词粗筛）

由 `python tools/topic_recall.py --markdown` 根据 `data/topics.yml` 生成。数字是**标题或摘要命中召回关键词**的论文数，会有噪声，也会漏掉没写关键词的论文；只用来判断各方向数据量够不够，最终归类以 AI 判别加人工复核为准。

目录规模：2024 年 16,013 篇，2025 年 12,987 篇，2026 年 19,983 篇。

| 主题 | 细分方向 | 首期 | 2024 | 2025 | 2026 | 候选中被引最高 |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 自驱动实验室 | 自主实验平台与闭环系统 | 是 | 12 | 17 | 62 | Autonomous mobile robots for exploratory synthetic chemistry（392） |
| 自驱动实验室 | 实验设计与贝叶斯优化 | 是 | 258 | 191 | 400 | Fault diagnosis of hydro-turbine via the incorporation of bayesian alg（429） |
| 自驱动实验室 | LLM 科研智能体与实验规划 | 是 | 24 | 49 | 105 | Accelerating scientific discovery with Co-Scientist（1,301） |
| 自驱动实验室 | 实验机器人与自动化硬件 | 是 | 17 | 15 | 31 | Autonomous mobile robots for exploratory synthetic chemistry（392） |
| 自驱动实验室 | 实验数据与标准化 | 否 | 0 | 0 | 0 | — |
| 虚拟细胞 | 单细胞基础模型 | 是 | 12 | 10 | 24 | scGPT: toward building a foundation model for single-cell multi-omics （2,144） |
| 虚拟细胞 | 扰动响应预测 | 是 | 17 | 34 | 50 | scGPT: toward building a foundation model for single-cell multi-omics （2,144） |
| 虚拟细胞 | 空间转录组与组织建模 | 是 | 110 | 152 | 230 | Unsupervised spatially embedded deep representation of spatial transcr（499） |
| 虚拟细胞 | 细胞状态、轨迹与调控网络 | 是 | 51 | 58 | 64 | Improved reconstruction of single-cell developmental potential with Cy（317） |
| 虚拟细胞 | 多组学整合与细胞图谱 | 是 | 51 | 55 | 99 | scGPT: toward building a foundation model for single-cell multi-omics （2,144） |
| 合成优化 | 逆合成规划 | 是 | 27 | 32 | 31 | Large language models to accelerate organic chemistry synthesis（106） |
| 合成优化 | 反应结果与产率预测 | 是 | 54 | 49 | 63 | Transfer learning in environmental remote sensing（563） |
| 合成优化 | 反应条件推荐与优化 | 是 | 6 | 1 | 9 | An automatic end-to-end chemical synthesis development platform powere（259） |
| 合成优化 | 可合成性评估与材料合成 | 是 | 18 | 20 | 36 | A generative artificial intelligence framework based on a molecular di（132） |
| 药物发现 | 靶点发现与成药性 | 否 | 22 | 33 | 59 | Accelerating scientific discovery with Co-Scientist（1,301） |
| 药物发现 | 生物分子结构与复合物预测 | 是 | 95 | 91 | 141 | Accurate structure prediction of biomolecular interactions with AlphaF（19,715） |
| 药物发现 | 分子对接与结合亲和力 | 是 | 136 | 201 | 208 | Design of target specific peptide inhibitors using generative deep lea（393） |
| 药物发现 | 虚拟筛选与苗头发现 | 否 | 49 | 62 | 104 | An artificial intelligence accelerated virtual screening platform for （334） |
| 药物发现 | 分子生成与从头设计 | 是 | 85 | 106 | 118 | Structure-based drug design with equivariant diffusion models（681） |
| 药物发现 | 先导优化 | 是 | 17 | 32 | 43 | Reinvent 4: Modern AI–driven generative molecule design（557） |
| 药物发现 | ADMET 与毒性预测 | 是 | 38 | 59 | 81 | A small-molecule TNIK inhibitor targets fibrosis in preclinical and cl（423） |
| 药物发现 | 抗体设计 | 是 | 24 | 36 | 32 | The Virtual Lab of AI agents designs new SARS-CoV-2 nanobodies（596） |
| 药物发现 | 蛋白与多肽药物设计 | 否 | 20 | 41 | 48 | One-shot design of functional protein binders with BindCraft（528） |
| 药物发现 | 药物重定位与联合用药 | 否 | 46 | 62 | 66 | Accelerating scientific discovery with Co-Scientist（1,301） |
| 药物发现 | 分子表征与性质预测 | 否 | 64 | 84 | 78 | Large language models for scientific discovery in molecular property p（267） |

## 初步判断（供组会讨论）

- 当前目录比计划书写的大很多（2025、2026 年各有 1.3 万、2 万篇），所以多数方向三年都有几十到几百篇候选，可以按年出 Top 10。
- **实验数据与标准化**：0 篇，建议首期去掉。
- **反应条件推荐与优化**：每年个位数，建议并入「反应结果与产率预测」，合成优化保留 3 个方向。
- **单细胞基础模型**、**闭环平台**（2024 年）、**实验机器人**、**抗体设计**每年只有十几到三十几篇候选，经过 AI 判别后可能凑不满 Top 10，页面要如实显示数量。
- **实验设计与贝叶斯优化**、**对接与亲和力**的候选量偏大，其中「active learning」等词的误召回较多，AI 判别时要严格执行排除标准。**先导优化**原先用「多目标优化」召回，混进了超材料、检索增强生成等无关论文；现在要求和分子或药物同时出现，每年降到 17–43 篇。
