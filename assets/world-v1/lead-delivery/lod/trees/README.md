# 树木 LOD1（30% 面数）

来源：Poly Haven CC0（`assets/world-v1/entrance-004/trees/*.glb`）
方法：Blender Decimate Collapse ratio 0.30，其余不变（UV、材质、alpha 叶卡保留）

| 文件 | 原三角 | LOD1 三角 | 比例 |
| --- | --- | --- | --- |
| island_tree_02-lod1.glb | 200,751 | 60,225 | 30% |
| jacaranda_tree-lod1.glb | 196,328 | 58,897 | 30% |
| tree_small_02-lod1.glb | 195,987 | 58,795 | 30% |

## 用法（二选一）

**A. 直接替换（最省事）**
把三棵树的源文件替换为 LOD1，全园生效。近景凑近看会略糊，但树冠轮廓与叶卡都保留。

**B. 双档 LOD（推荐）**
保留原文件，运行时按距离切换：
- <35m：原模型
- ≥35m：LOD1
交接处 30–40m 留 5m 滞回，避免抖。

## 视觉对比

`tree-before.png` / `tree-after.png`：同机位、同光，30% 版的枝干与叶团仍在，
只是细叶减少；在 3m 以外肉眼差别很小。

## 预期收益（按运行时统计）

入口组里 `island_tree_02` 4 个实例、`jacaranda_tree` 3 个、`tree_small_02` 2 个，
每棵运行时约 12 万三角：

- 全换 LOD1：入口三角 **−70%**（约 −1.7M）
- 全局 11.13M → 约 **9.4M**；配合入口构件 LOD1 可到 8.5M 左右

仍不到 6M，但这是目前**单项收益最大**的一步。
