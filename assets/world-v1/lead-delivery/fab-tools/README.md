# Fab 资产转换工具

把 Fab 免费包里的 FBX/OBJ/GLB 批量转成游戏可用 GLB，并生成来源登记表。

## 用法

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b ^
  -P assets\world-v1\lead-delivery\fab-tools\fab_convert.py -- ^
  "C:\Users\ROG\Desktop\507\fab-free\哥特构件" ^
  "assets\world-v1\lead-delivery\fab-out" ^
  --max-tris 8000
```

参数：
- 输入目录：放 Fab 解压后的 .fbx/.obj/.glb/.gltf
- 输出目录：生成同名 .glb + manifest.json
- `--max-tris`：超过就减面（可省略）

## 每个文件会做什么

1. 导入并合并网格
2. 应用旋转与缩放
3. 原点移到**底面中心**（脚踩地面，轴心在原点）
4. 超过面数上限则 Decimate
5. 导出 GLB（Y-up，+Z 朝前）
6. 追加一条登记：源路径、三角形、尺寸、许可证（占位）

## 登记表

`manifest.json` 里每条：

```json
{
  "name": "gothic-window-frame",
  "source": "C:/.../fab-free/gothic/WindowFrame.fbx",
  "file": "gothic-window-frame.glb",
  "triangles": 4210,
  "sizeM": [1.8, 2.4, 0.35],
  "licence": "FILL IN (Fab item + author + licence)"
}
```

**`licence` 必须人工填写**：Fab 免费包也有不同许可（CC0 / CC-BY / 商用限制）。
未填写的条目不要进主分支。

## 已验证

用入口区的 15 个游客模型跑过一遍：8 个成功转换、减面到 8,000 三角，
尺寸 0.9–2.1m，原点都在脚底。
（示例见同目录 `manifest-example.json`）

## 它不能做的

- 不会自动配 PBR 贴图（需要按 `material-overrides.json` 的规则挂）
- 不会改碰撞体（要在 layout 里单独写）
- 不会判断许可证（必须人工）
