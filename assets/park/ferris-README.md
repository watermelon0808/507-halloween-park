# 原创摩天轮吊舱

本资产由本项目的本地 Blender 脚本构造，未使用外部模型、贴图、字体或联网生成服务，许可按项目自身约定执行。

- `ferris-cabinet.glb` 是原点处的 `cabinet` 模板。八个游戏吊舱共用模板的几何与材质，原父节点、座位位置和运行轨迹保持不变。
- `ferris-cabinet.blend` 保留可编辑源文件。显示 `SOURCE_EDITABLE_unhide_to_edit` 集合，可编辑独立构造件、曲线和修改器；合并后的八个对象用于游戏导出。
- `ferris-preview-exterior-day.png`、`ferris-preview-exterior-night.png` 是独立布光预览；`ferris-preview-first-person.png` 使用真实座位眼位，并以远处的预览标记检查前窗。
- `ferris-build-report.json` 与 `ferris-runtime-validation.json` 记录体积、模型范围、面数和视线检查。

真实第一人称眼位为吊舱局部坐标 `(0, 0.51, -0.34)`，面向 `+Z`。前窗 `x=-0.6..0.6`、`y=0.2..1.05` 保持开放；坐垫上表面为 `-0.15`，地板上表面约为 `-0.7`。车顶内外都有厚度，脚下空间保持中空。

在项目根目录重建：

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' --background --python tools/build-ferris-art.py
```

该命令会重新生成本目录同名前缀的模型和预览。手工编辑源文件后请先另存，再决定是否重建。预览中的地面、摄影灯和远景标记不会导出到游戏模型。
