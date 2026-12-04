# 扫帚握杆动作第三版

`editable.blend` 从第二版角色工程派生。修正了右手接杆、左手扣紧、双手稳定握杆和左右手松开时的指节角度。木杆和铜圈仍用游戏中的模型。没有拉伸骨骼，也没有改动底层几何。保留原先起飞、落地和收杆的时间节点。

常规动作在每秒 96 个采样点检查手掌、指尖和指节。几段较快的接触过渡在每秒 384 个采样点加密。校验除了三角形角点，也检查边中点和中心，防止漏掉完全进入木杆的皮肤表面。

`character.glb` 只有起飞、下降和稳定骑行三段的手部骨骼旋转换成了本版曲线。其他八段动作、扫帚轨迹、材质、网格及 68 根骨骼的蒙皮使用第二版数据。

## 验证结果

- 游戏代码对第一、第三人称分别检查了 762 个可见时刻。两种视角都未检出手部进入木杆或铜圈。两种视角的腕部位置差不超过 0.013 mm。[游戏几何校验](qa/runtime-broom-contact.json)
- 将最终 GLB 导入 Blender 后逐点核对了 551 个起飞、521 个落地及 481 个稳飞时刻。最大测量相交为 0.0634 mm，小于 0.3 mm 验收容差。[Blender 重导入校验](qa/reimported-hand-contact.json)
- 六张近景覆盖接杆、手指扣紧、双手稳握和先后松手。[握杆分段特写](qa/grip-phases.jpg)

这份 GLB 的 SHA-256 为 `8bc0f384e19c129f9651d6776f921e1a5a8ec1f3c81a9a42019d8b86be034c76`。

## 重建和验证

1. 用 Blender 5.2 打开 `action-reference-02/editable.blend`，以后台模式运行 `build_hand_clearance.py`。
2. 打开此目录写出的新 `editable.blend`，以后台模式运行 `refine_hand_interpolation.py`，生成多采样间隔的曲线。
3. 用 Python 运行 `merge_hand_channels.py`，把新的手部旋转轨迹合入原始 GLB。接着运行 `measure_motion.py` 检查手腕和手指在相邻帧的变化。
4. `review_hand_clearance.py` 读取最终 GLB 并匹配实际扫帚。可用 `--rate 240 --renders` 导出采样记录和接杆、稳握、松手的特写。

手部材质与网格来源沿用上一版。MakeHuman 官方 hm08 角色基础和官方配套皮肤的校验记录位于 `third-party/mpfb-2.0.18-pilot-20261116/official-young-male-material-verification.json`，这些资源采用 CC0。
