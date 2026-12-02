# 美术资产台账

## 003 独立入口候选 · 2026-12-02

| 位置 | 当前使用 | 运行与来源证据 |
| --- | --- | --- |
| 中轴门楼与入口广场 | 001-R1 制作人锁定、002-A 正式选材，独立场景按原件合场 | [两个锁定哈希及文件大小](../output/507-ART-003/evidence/run-assets.json) |
| 两翼乔木 | 三种真实母株，四个点位，共用近远两级，近景叶冠微风、距离投影 | [可编辑母本与运行件](../output/507-ART-003/trees/) · [来源、作者及衍生登记](../output/507-ART-003/trees/sources.json) |
| 草坪、草丛、花坛与灌木 | 实拍草坪地表、近景草丛、三株开花勋章菊母株、灌丛与酢浆草；三层花坛和四只侧花箱分别适配昼夜 | [运行件及纹理预算](../output/507-ART-003/gardens/resource-budget.json) · [来源登记](../output/507-ART-003/gardens/sources.json) |

园林新增内容为待审候选。固定机位、眼高自由镜头和独立植物标本见[本轮审核页](../output/507-ART-003/审核入口.html)。

## 门楼 R1 与广场铺装候选

| 资产 | 版本与状态 | 可编辑母本、运行件及检查 |
| --- | --- | --- |
| 月蚀双塔门楼 | 001 已有条件通过；R1 为一次收尾候选，待制作人确认 | [Blender 与 GLB](../output/507-ART-001-R1/model/) · [原模型与新增构件的几何对照](../output/507-ART-001-R1/model/geometry-integrity.json) · [复杂度与材质](../output/507-ART-001-R1/model/model-statistics.json) |
| 入口广场、花坛环铺、路缘与侧阶 | 002 独立试场，A/B 共用铺法及米制坐标 | [Blender、两套运行件与制作脚本](../output/507-ART-002-paving/model/) · [尺寸及批次](../output/507-ART-002-paving/model/geometry.json) · [覆盖和台阶落点](../output/507-ART-002-paving/model/walking-surface.json) · [第三方登记](../THIRD_PARTY_ASSETS.md) |

## 507-ART-002　入口环境独立试样

本批编号带任务前缀，例如 `002-G01` 指草地，`001/G01` 指上一轮砂岩。正式资产清单以 v5 的冻结库存为准。方石材质、石阶、草地材质、单簇立体草、勋章菊和冷杉单株已在独立环境按米制实拍。作者、许可、纹理、三角数、样本文件与原始来源见[第三方登记](../THIRD_PARTY_ASSETS.md)和[选材册](../output/507-ART-002/catalog.html)。正式接入须另行取得美术验收。

交接盘点日期为 2026 年 12 月 2 日。状态依次记录为参考或占位、制作候选、导出、接入、实机自检、总监审核、制作人验收。来源或授权缺证的项目标为待核。

## 507-ART-001　月蚀双塔门楼候选

外部资产逐件使用稳定编号。拟选、已取得、Blender 派生、实机验证和获准使用各自记实。[第三方资产登记与候选](../THIRD_PARTY_ASSETS.md) 集中维护作者、商品和许可链接、AI 限制、获取日期、原始规格、优化版本、实际使用位置及审核状态。下方首轮门楼候选的来源和哈希继续对应原交付件。

G01 是首次取得的第三方试片材料。Rob Tuytel 的 White Sandstone Blocks 02（Poly Haven，CC0）于 2026-12-02 用于独立两塔外墙试片；已在 Blender 和 Three.js 对版，执行方建议保留首轮石灰岩。其他分区素材仍在选型。 [G01 昼夜对照](../output/507-ART-001-material-study/runtime/gate-stone-comparison.jpg)

来源为 S01／S02 定稿、冻结 Tripo V03 的轮廓控制和本轮 Blender 实体重建。运行 GLB 为 19,065,580 字节，SHA-256 为 `56eb467948f27e54e45a5c645a447cdf054e72496c6755742a0d226a1ffbbda3`。23 个网格节点、20 种材质、15 张嵌入式 1024 像素 PBR 图。GLB 与原母本分开登记，已完成独立预览、自检，待总监和制作人审核。[候选母本与来源](../output/507-ART-001/model/model-notes.md) · [模型规格及校验值](../output/507-ART-001/model/model-statistics.json)

## 文件索引与既有台账

- [资产文件索引 CSV](asset-files.csv) 包含 27,452 个项目文件。其中模型及可编辑工程 1,534 个，图片、纹理和参考文件 25,912 个，音视频 6 个。文件数包括版本、压缩派生和研究帧。覆盖 `assets/` 内的主要美术格式以及 v5 的 27 张概念图和高地 8 张建模参考。另存的素材原件按项目记录追溯。
- [v5 实际运行清单](../assets/world-v1/main-park-v5/layout.json) 登记 18 个 GLB。盘点逐件计算 SHA-256 与字节数，和封版登记一致，合计约 78.8 MiB。 [设施、天空来源](../assets/world-v1/main-park-v5/attractions/asset-provenance.json)
- [历史 Blender 资产台账](../assets/production/manifest.json) 有 134 条资产类型，110 条标为已集成待审，24 条为计划。 [联机世界资产目录](../assets/world-v1/world.json) 登记场景包、地域、区域陈设、交互锚点和资产地址。按具体运行线查询启用状态。
- CSV 对有记录的历史项引用台账原状态，对 v5 在用文件写入校验值。其余候选及历史源的状态和授权按批次记录核对。GLB 内嵌贴图随 GLB 登记。

## v5 主园区主要资产

| 主件 | 来源及制作方式 | 当前状态 |
| --- | --- | --- |
| 双塔门楼和月蚀环 | 即梦参考与 Tripo 门楼，Blender 整理并钻出真实斜孔，保留 UV。Three.js 放置金属环、实体月牙与夜灯 | 白天观看角度可透见天空，昼夜已实拍，待验收。门楼 QA 通过仍记有重复顶点和隐藏反背面 |
| 花坛、两辆餐车和南瓜小人 | v5 Blender 花坛源，补三层可编辑花池、真布棚与食品陈列，南瓜小人为既有项目单体 GLB，夜间独立暖光照刻面 | 白昼花池／餐车，万圣夜南瓜小人；后者为固定布景 |
| 主街店铺、橱窗、道路与庭园 | 从独立入口－湖区 v5 Blender 母本选择性导出建筑，橱窗的药瓶与钟表、部分庭园、铺装及植物为运行时实体网格。石板有可核对的独立项目材料母块 | 进场已实拍，连续门面差异和近景陈设需审核 |
| 月影换装室 | 即梦／Tripo 建筑壳经 Blender 重做门面，移除烘焙乱码，重建五字中文实体门头与室内陈设。v6 三个运行 GLB，运行时镜面 | 进店视线、衣架与三镜在场，v5 待接玩法。早期 atelier GLB 留档 |
| 湖前广场、台座与 BOSS | Blender 台阶与台座，用户的 `Hero_rigged.glb` 派生 6 米角色。运行时近景灯位与木石道路 | BOSS 静态展示，六张桌位落位，独立 v5 无挑战功能 |
| 栈道、湖岸、月幕剧场和湖秀 | 程序化实体地形、水面、板条、扶手与灯具合批。剧场依概念制作，运行时水幕、喷泉、粒子烟花与灯光 | 栈道平面中心线 730 米，扶手间净宽约 2.504 米；已做同机位昼夜实拍 |
| 摩天轮、木马、海盗船、跳楼机 | v5 即梦与 Tripo 候选，Blender 重建或精修机械结构、灯位和动作，再导出 GLB | 五台在场中的四台，动画播放已实拍。摩天轮轮盘约 Ø87 米，总高约 98.5 米，木马檐径 27.71 米 |
| 过山车 V04 | Blender 制作闭合的 760 米轨道、站台和两个列车动画，双竖环与斜翻滚；实查法线和重叠 | 在场并播放，设施版乘坐玩法仍待接入 |
| 飞行环、空岛、锁链、龙 | 独立 v5 飞行环及天空 GLB，Tripo 基础模型经 Blender 修整，龙摆翼与航线由引擎驱动 | 远景与动态展示已实拍 |
| 高地八项 | 即梦 Seedream 5.5 单体参考，位置、前场和候乘区已落位 | 八台实体模型待生成。 [参考图目录](../output/main-park-v5/asset-generation/highland-v5/) |

主要可编辑源见 [v5 母本目录](../assets/production/main-park-v5/)、[入口与主街母本目录](../assets/production/main-park-construction/entrance/) 及各 GLB 的来源表。历史目录保留制作过程和已发布版本。

## 历史及独立研究资产

| 分组 | 来源、现状与审批 |
| --- | --- |
| 旧主园区和七区 | `assets/park/`、`assets/world-v1/`、`assets/production/entrance-lake-v1/`、`entrance-lake-v2/` 与 `assets/production/world-v1/` 保存整体场景、设施、区域包、室内、角色与道具。七个主题区保留历史结构，当前主园区范围的外区关闭。 |
| 日间访客、经典骷髅、换装 | 联机世界有日间游客主线路、经典骷髅回退及换装资产。三个动作参考和独立手部动力学试验属不同批次。手腕、绑带、极限握拳、持物接触需看对应批次。 [资产研究目录](../assets/production/character-studies/day-visitor-v1/) |
| 巡游 100 名角色 | 来自历史巡游 roster 与不同的模型批次。100 是名单身份数。v5 暂停整个游园 NPC 层。 [历史名单](../assets/production/world-v1/parade-cast-f/roster.json) |
| 具名角色研究与扫帚 | 独立 Blender 母本、试姿和 GLB 留档。项目中的 Harry20 仍为未批准研究，记录了整体几何／材质 QA 问题，扫帚用于握姿对照。发行用途的美术来源或授权待核。 [研究记录](../assets/production/player-harry-nimbus-k/harry-01/attempt20/README.md) |
| 技能、美术特效 | 含 Blender 实体发射、雷电／晶体或符文等模型，运行着色器、粒子、光照、轨迹和后处理承担动态反馈。公开、开发和独立研究的可见效果不同。 [技能载体](../assets/production/world-v1/vfx/README.md) |
