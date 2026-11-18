# 领口和布料独立增强稿

这些模块只供父任务在已打开的 `HARRY18_REVIEW` 新场景中通过官方 MCP 手动调用。没有启动 Blender、没有渲染、没有保存或导出，没有改游戏。仅 Python AST 语法检查通过，实际 Blender API、模型和材质效果仍待执行与检查。

`cloth_material_detail.py` 的入口为 `inspect_materials()`、`apply_material_detail(dry_run=True)` 和 `apply_material_detail(dry_run=False)`。它读取当前副本的 shader 链接和少量 ORM/UV 采样；应用时复制 mesh，换成独立的深木炭羊毛/暗酒红内衬材质，不再次改肩或叠加 `refine_neutral`。粗糙度、微织纹和 sheen 均为新 shader。原材质和图片不改。程序纹理须另做贴图烘焙，不能直接认为 GLB 已支持完整视觉效果。

`collar_edge_study.py` 的入口为 `inspect()`、`refine(dry_run=True)` 和 `refine(dry_run=False)`。白领只给既有展开中段增加轻微滚折，保护领座、尖角和轮廓；两段小倒角限定在局部的锐利边。黑领内壳只有在应用 Solidify 的配对顺序经过校验后才向外壳收薄至约 1.6 mm，外轮廓不改。如果配对无法确认，默认停止，可明确传 `thin_black=False` 只看领面和圆边。倒角保留为修改器，没有全局 Subdivision，也没有改变作者网格的 UV 或权重。

两个模块应用前都应先看 dry-run。旧 mesh 名记录在对象自定义属性中，可直接恢复。领口倒角在 modifier 栈末尾，仅供当前外观稿；正式导出前需要在静止姿态确认拓扑和蒙皮，不能把它当成骑乘验收。

下摆加环的最小安全方案见 `SKIRT_RING_PLAN.md`。这是方法说明，没有执行。新增环不能独自解决四根长袍骨的硬板变形。
