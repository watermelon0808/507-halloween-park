# 原创入口资产

此页记录本项目新建的入口模型。入口模型没有使用外部模型、贴图、字体或联网生成服务，石拱、塔楼、锻铁、窗框、门房和南瓜均由本地 Blender 脚本构造。入口资产使用项目自身的许可约定；`textures` 子目录另有 CC0 步道贴图，其来源见该目录的 README。摩天轮吊舱说明见 `ferris-README.md`。

- `crafted-entrance.glb`：游戏用模型，采用园区世界坐标，十二个 PBR 材质分区，不需要额外贴图或解码器。
- `crafted-entrance.blend`：可编辑源文件。展开并显示 `SOURCE_EDITABLE_unhide_to_edit` 集合，可编辑独立构造件、曲线和修改器；合并后的十二个对象是游戏导出版本。
- `entrance-preview-day.png`、`entrance-preview-night.png`：Blender 独立布光预览。游戏中的最终效果还取决于园区灯光和后处理。
- `build-report.json`：面数、文件体积及生成版本记录。
- `runtime-validation.json`、`headroom-validation.json`：glTF 加载、相机替换、通道净空和塔楼边界的验证记录。

重建入口：

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' --background --python tools/build-park-art.py
```

请在项目根目录执行。此命令会重新生成本目录的同名模型及预览；手工编辑源文件后，先另存一份，再决定是否重新运行生成脚本。

模型保留 Blender 导出器的普通工具元数据。当前版本不包含烘焙背景图片，也没有把整张预览图用作模型表面。
