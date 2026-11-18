# 18号服装外观研究辅助模块

本模块供主代理通过官方 Blender Lab MCP 在 `HARRY18_REVIEW` 工作副本中调用。没有启动 Blender UI、渲染、改写旧源文件或修改游戏。模块仅完成 Python 语法编译，尚未在 Blender 中执行，不能称为建模或验收完成。

先调用 `inspect()`、`refine_neutral(dry_run=True)`；只有场景、独立外袍对象、Z向高度和56骨合同匹配才允许 `refine_neutral(dry_run=False)`。默认不改材质。可选的材质研究先复制材质，只调图像法线强度、sheen和色调；若保留色调乘法，导出前须烘焙，不能把该节点当作已经支持的glTF贴图。

目标是小幅软化肩部平台、给下摆添加不等距细褶和轻微自然边缘，不替代新校袍裁片，也没有解决举手腋下露肤或骑乘硬板。旧裙摆只有五个纵向环与四个整体帮助骨，后续需增加纵向变形段或姿态修正形变，再用真实骑乘姿势验证。不要把局部顶点位移数字当成视觉质量。

主要对象为 `Harry_Connected_Tailored_Robe`、`Harry_White_Shirt_Sewn_Panels`、`Harry_Gray_V_Neck_Sewn_Panels`、`Harry_Folded_Collar_Sewn_Stand_And_Leaves` 和 `Harry_Red_Gold_School_Tie`。坐标为米，+Y向前、+Z向上。旧源肩关节约 `(±0.1296, 0.023, 1.2579)`，外袍腰为Z0.83，衣摆Z0.24，衣领Z1.36。

所有改动仍需真实正侧背、举手和骑乘视图、贴身层级检查及 Blender asset QA；当前用户批准与游戏集成状态均为否。
