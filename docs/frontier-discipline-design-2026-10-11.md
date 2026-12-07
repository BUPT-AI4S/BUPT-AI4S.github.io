# 前沿速递：按学科浏览论文与大模型解读

日期：2026-10-11。状态：用户已确认，页面已按方案实现。

## 与原调研报告的衔接

已查看《论文发现与解读网站页面设计调研报告》以及现有 papers.html、papers.mjs 和 papers.json。保留报告中的中文简介、主题导航和结构化解读建议，将原先“近期发现 + 会议筛选”的重心调整为“AI for 学科 + 文献列表 + 独立论文总结”。

重点参考 [PaperNotes](https://papernotes.org/) 的分类导航、带介绍的论文条目和独立解读页面。分类页样本为 [计算生物](https://papernotes.org/ICLR2026/computational_biology/)，详情页样本为 [Logical Phase Transitions](https://papernotes.org/ACL2026/llm_reasoning/logical_phase_transitions_understanding_collapse_in_llm_logical_reasoning/)。参考其组织方式，不复制其解读正文。

## 页面方案

1. 首页“前沿速递”保留入口，说明改为“按学科发现科学智能论文，阅读大模型生成的中文解读”。
2. 文献页以学科为主导航：AI for 数学、物理、化学、材料、生物、医学、气象、通信、地球科学、芯片；通用 AI 方法单列。交叉论文可出现在多个学科，仍对应同一条记录。
3. 每篇使用文字列表：中文标题、英文题目、会议或来源与年份、简短中文介绍，以及“阅读 AI 解读”“论文原文”两个明确链接。简介回答研究什么、提出什么方法、为什么值得看。搜索、细分领域、来源和年份筛选保留。
4. “阅读 AI 解读”和论文标题进入站内独立阅读页，例如 paper.html?id=5CZyPMgjUu。正文包含一句话总结、研究问题、核心方法、结果与证据、局限与适用边界、AI4S 启发、原文资源；桌面提供章节目录，手机折叠目录。
5. 阅读页注明大模型生成、依据的原文版本、生成日期及审核状态。缺少解读时显示“解读待补充”，不能让原摘要冒充完整总结。
6. 从阅读页返回文献列表恢复学科与搜索条件。可分享的地址直接打开对应解读，不依赖弹窗。

## 测试样例：AI for 气象

选用项目已有的真实论文 ClimaX，作为交互与内容样例，不表示最新收录趋势。

**ClimaX：天气与气候基础模型**  
ClimaX: A foundation model for weather and climate · ICML 2023

简介：ClimaX 用适应异构数据的 Transformer，在 CMIP6 衍生数据上预训练，再微调到天气预报和气候预测任务，探索跨变量、跨时空尺度的迁移。

[阅读 AI 解读测试样例](./samples/climax-ai-summary.md) · [论文原文](https://arxiv.org/abs/2301.10343v5)

## 实现范围与验收

预计修改 index.html 中板块文案、papers.html、static/css/papers.css、static/js/papers.mjs 和必要的数据字段；增加 paper.html 与对应阅读脚本，沿用现有配色与中英文切换。保留已有未提交工作。

验收：学科筛选正确；每篇简介与原文链接可见；ClimaX 解读可通过独立地址打开和刷新；返回后筛选条件保持；手机无横向溢出；缺失解读、未知论文 ID、加载失败有明确反馈。运行现有论文筛选测试，并检查桌面与移动端阅读流程。
