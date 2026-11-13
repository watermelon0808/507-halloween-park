# 暮光乐园：生活场景补充包

八个主题包各含两处街角或庭院，共十六处；公共区另有两座带牵引绳、拉环和钟舌的共鸣钟。可见曲面棚、螺壳、蘑菇、瓦顶、座椅、空心器皿、书页、叶片与浮雕牌均在 Blender 中制作。古都新增店牌使用中文。

长连接路随真实地形铺设并保留原地面支持，短坡和庭院登记可走面。昼间彩旗与夜间灯泡分节点切换。原 NPC、上下客与共用道路保留通路。

本批尚未接入游戏，也没有记录用户视觉批准。环境与服务场景不能当成八个已完成新玩法；共鸣钟的双人任务与权威动作由主开发接线。没有宣称二十台设备通过帧率测试。

`editable.blend` 是唯一共享源；`staging/` 含八个 GLB 与布局。`index.json` 和 `verification.json` 记录源、导出与真实 CPU 检查。GLB 已是游戏 X、上、负北坐标，不应再平移或重复旋转。

两张日夜 contact 拼自最终同源的三十二张实际 Blender 图，另有四张钟体细节。它们是孤立资产视图，使用记录中的评审补光，尚未表现完整地形、周边建筑或游戏实时照明，不能称为整园游戏实拍。

参考采用空间与功能组织，没有复制地图或角色资产：

- [环球 Celestial Park 官方介绍](https://www.universalorlando.com/web/en/us/epic-universe/worlds/celestial-park)：把枢纽、绿化、水景与休憩连接起来，让设施之间有可停留空间。
- [迪士尼 Main Street Bakery 官方页面](https://disneyworld.disney.go.com/en_CA/dining/magic-kingdom/main-street-bakery/)：主街店面要有实际饮食和停留用途，并与街景主题一致。
- [北京欢乐谷官方站](https://bj.happyvalley.cn/)：园区服务同时包括餐饮、主题商品、交通和导览，不能只有项目清单。

已有纹理许可与归属沿用 `assets/production/entrance-lake-v2/textures/sources.json`。新道具颜色、粗糙度与法线图集为本批本地绘制。中文采用本机字体转浮雕几何，未分发字体文件。保留普通 Blender 与导出器元数据。
