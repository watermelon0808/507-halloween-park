# 暮光乐园第三方美术资产规范与登记

## 2026-12-02　003 入口园林

使用以下八组免费 CC0 资产，均在本地调整和派生。商业使用和改编依据[Poly Haven 许可](https://polyhaven.com/license)及[ambientCG 许可](https://docs.ambientcg.com/license/)。

| 类别 | 作者与原件 | 派生用途 |
| --- | --- | --- |
| 三种阔叶树 | Rico Cilliers，[Tree Small 02](https://polyhaven.com/a/tree_small_02)；Rico Cilliers 与 Rob Tuytel，[Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree)、[Island Tree 02](https://polyhaven.com/a/island_tree_02) | Blender 母本、双级网格、枝叶遮罩和近景微风 |
| 灌木及地被 | Rico Cilliers，[Shrub 02](https://polyhaven.com/a/shrub_02)、[Shrub Sorrel 01](https://polyhaven.com/a/shrub_sorrel_01) | 侧翼草缘、花坛边及花箱内的低层种植 |
| 花卉与草丛 | James Ray Cock、Jenelle van Heerden，[Flower Gazania](https://polyhaven.com/a/flower_gazania)；Rico Cilliers、Rob Tuytel，[Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | 复用 002 选材，按开花状态选株和整理叶丛，用实例组合 |
| 草坪地表 | Lennart Demes / ambientCG，[Grass005](https://ambientcg.com/view?id=Grass005) | 三张 1024 方形纹理，保留源 XMP，压缩为 2,592,462 字节 |

[乔木源格式、日期、逐件哈希及派生记录](output/507-ART-003/trees/sources.json) · [花草原件、授权与派生](output/507-ART-003/gardens/sources.json) · [最终运行件](output/507-ART-003/evidence/run-assets.json)

## 2026-12-02　门楼收尾与入口铺装

本轮使用 Poly Haven 的三套 CC0 1.0 材质，可商用及二次加工。原件和下方记录的派生图在本地处理。归档只含材质文件及项目实拍。门楼自制蓝瓦和日间黄铜环的制作记录随 Blender 母本保存。[平台资产许可](https://polyhaven.com/license)

| 使用位置 | 作者及来源 | 实际获取和处理 |
| --- | --- | --- |
| 门楼立面、檐口和柱头 | Rob Tuytel，[White Sandstone Blocks 02](https://polyhaven.com/a/white_sandstone_blocks_02) | 复用已取得的 1K 砂岩，从完整石面取色、粗糙度与法线，保留模型各自的砌缝。[选材及派生记录](output/507-ART-001-R1/model/source-decisions.json) |
| 铺装 A 主石、边带与石缘 | Charlotte Baglioni，[Granite Tile 03](https://polyhaven.com/a/granite_tile_03) | 免费取得 2K 三通道，经裁选、重排 UV 和打包进入独立铺装场景。[原件、实尺与哈希](output/507-ART-002-paving/sources/granite_tile_03/source.json) |
| 铺装 B 主石 | Dimitrios Savva 摄影、Dario Barresi 处理，[Slab Tiles](https://polyhaven.com/a/slab_tiles) | 免费取得 2K 三通道，放在同一组实体石块上对照。[原件、实尺与哈希](output/507-ART-002-paving/sources/slab_tiles/source.json) |

## 507-ART-002　入口第一批选材

[离线商品及预览册](output/507-ART-002/catalog.html)收录铺装、路缘台阶、草坪草丛、树木、花卉灌木和花坛园林构件。台账按任务区分编号。六件试样于 2026-12-02 匿名取得，均为 CC0，只用于独立选材场景。申请使用须关联合格的具体版本及定稿位置。

| 本批编号 | 作者及实物 | 获取、原件及派生凭证 |
| --- | --- | --- |
| 002-P01 | Charlotte Baglioni，方石铺装。采用三张原版 1K 图，实尺每 2.5 m 一次平铺。 | [原始通道、尺寸和 SHA-256](output/507-ART-002/samples/paving/source.json) |
| 002-K02 | tevy，Stone Vault Stairs。使用原版 LOD1 GLB，5,030 三角面。 | [许可、发布者校验及文件规格](output/507-ART-002/samples/paving/stone-stairs-source.json) |
| 002-G01 | Charlotte Baglioni，Leafy Grass。采用三张原版 1K 图，实尺 2 × 2 m。 | [原始通道与校验](output/507-ART-002/samples/lawn/source.json) |
| 002-G02 | Poly Haven，Grass Medium 01。将一个草形和原厂叶缘遮罩打包成可实例化 GLB。 | [作者、许可与源文件](output/507-ART-002/samples/plant/source-manifest.json) · [Blender 检查](output/507-ART-002/samples/plant/blender-qa.json) |
| 002-F01 | James Ray Cock、Jenelle van Heerden，勋章菊。八个原始花形共用一个带叶缘遮罩的材质。 | [作者、原件、派生及 SHA-256](output/507-ART-002/samples/garden/source.json) |
| 002-T01 | Rico Cilliers、Rob Tuytel，冷杉树苗 B。按字节范围取得这一株的完整原始几何和一套 1K 通道，复核主干、枯枝和针叶。 | [源文件字节范围、单株规格与派生记录](output/507-ART-002/samples/tree/source.json) |

[试样实拍与性能](output/507-ART-002/试样记录.md)记录可用位置与现阶段局限。其余拟选项均留作商品调研。

2026 年 12 月 2 日起执行。优先复用成熟资产，把制作时间用在专业二次加工、核心造型定制和昼夜实机对版。当前可做 507-ART-001 门楼试片；入口广场、暮光大街和环湖区域先保留候选。验收职责与冻结范围见[开发规则](AGENTS.md)和[任务清单](PROJECT_CONTROL/TASK_LIST.md)。

## 从选材到接入

1. **按镜头筛选。** 先写明地点、玩家距离、对应定稿和要解决的问题，再查单件资产。优先免费、写实、能在浏览器实时渲染的模型和完整 PBR 材质。道路与地砖、土石、草木花卉、街道家具、商业陈设、建筑装饰、木石金属和 HDRI 都可研究。主题轮廓、招牌、纹章和关键节点按项目定稿定制。
2. **获取前核对。** 打开作者或平台的具体资产页。记录当前售价及档位、作者、许可版本和署名义务、AI 标签与条款、原格式、尺寸及复杂度、拟用位置。模型看三角面、材质槽、LOD；材质看真实覆盖尺寸、通道及分辨率；HDRI 看动态范围和光源方向。未公布的值写“待实测”。需要登录、手动领取或付费时，将商品链接、档位、价格和用途交制作人，由制作人完成操作。
3. **按许可处理。** 分别核对商业游戏使用、改编、署名、原件再分发及生成式 AI 输入权限。若禁止 AI 输入，受限模型、纹理及含受限内容的渲染图都不得送到即梦、Tripo、图像生成或多模态审图服务。有疑义时限于许可明确的本地非生成式 Blender／Three.js 操作，查清后再扩展用途。允许代码辅助编写转换脚本与把素材本身上传给模型是两种不同操作。
4. **做好 Blender 工作副本。** 优先 GLB、glTF、Blend、FBX 和完整 PBR。留存许可凭证和可追溯的原件，统一米制比例、轴向、枢轴、材质响应、纹理密度和色彩空间。基色使用 sRGB，法线和粗糙度按数据读取，核对法线方向和金属度。保留真实轮廓、接缝和结构厚度。UE 专用包先核实跨引擎授权、可用格式与材质重建成本；进入 Three.js 前须导出并验证实际运行文件。
5. **按使用位置优化。** 重复长椅、灯具和同种植株按几何与材质分组，适合时使用 InstancedMesh。树冠、繁花和扫描石做合适的 LOD，实看跨级跳变、叶片透明叠绘和阴影成本。纹理按可见像素选择分辨率，确有收益再上 KTX2，检查近景法线和透明边缘。HDRI 先做低分辨率 PMREM 反射测试。记录派生文件、SHA-256、体积、三角面、材质数以及实测帧时和 draw call。
6. **实机验收后再扩用。** 在独立候选内，用同分辨率、机位、FOV、昼夜设置对照冻结版和定稿，检查走近时的尺度、重复图案及性能。每件按“拟选 → 已取得 → 已二次加工 → 已实机自检 → 总监审核 → 制作人验收”登记，可以在任何一步淘汰。未经审核不批量替换，不覆盖冻结版本。

## 四个平台如何核权

| 平台 | 获取及使用要点 | 官方条款 |
| --- | --- | --- |
| Poly Haven | 公共资产文件采用 CC0，可商用、改编和再分发。官网标志、展示渲染及用户作品等另有条款。需要参考图时，优先用有权处理的实际资产自行渲染。资产详情中另核实是否已经开放免费下载。 | [资产许可及网站条款](https://polyhaven.com/license) |
| ambientCG | 下载资产及官方材质预览适用 CC0 1.0；原始文件可用于游戏。项目仍保留作者、出处和下载版本。 | [许可说明](https://docs.ambientcg.com/license/) |
| Fab | 核对 Standard、CC BY 或 Reference-Only，记录实际价格档与 AI 使用字段。Standard 允许在兼容工具中加工并随项目发行，限制单独分发素材。可编辑原文件、公开可下载 GLB 和提交给外部审图服务的内容需按具体许可安排，不把原包当附件发出。 | [Fab EULA](https://www.fab.com/eula) · [许可、价格与 NoAI](https://dev.epicgames.com/documentation/fab/licenses-and-pricing-in-fab) |
| Sketchfab | 逐模型核对可下载状态、实际许可、NoAI 及署名。CC BY 4.0 使用时保留作品、作者、来源及许可链接，注明改动。NoAI 禁止相关内容进入生成式数据集、模型开发或作为输入。“CreatedWithAI”描述来源。 | [平台条款第 15 节](https://sketchfab.com/terms) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## 分区候选

下列价格、许可与格式于 **2026-12-02** 核对。表内面数、尺寸和格式来自官方页面或官方模型目录，实收记录另列于下节。Poly Haven 与 ambientCG 行均为公开免费 CC0 素材，拟取前复核当日页面。主街两种地面分别考虑主街边带与支巷，最终只按既定铺装分区选用。

| 编号／拟用位置 | 作者、规格与价格 | 美术取舍与加工 | 单件链接 |
| --- | --- | --- | --- |
| G01 门楼塔身石面 | Rob Tuytel，White Sandstone Blocks 02，CC0，免费。可平铺 PBR，公开宽度 2 m，最高 8K | 浅砂岩的颗粒与崩边可作石灰岩表面效果的对照。与原定稿核对洁净度和砌块大小；限塔身弧墙试片。 | [Poly Haven](https://polyhaven.com/a/white_sandstone_blocks_02) |
| G02 门楼灯帽的铜边 | ambientCG，Metal 057 A，CC0，免费。干净铜面，1K–8K JPG／PNG PBR 包 | 只考虑局部铜饰的粗糙度变化。月蚀环保留原有金色金属，不把红铜铺到全环。 | [ambientCG](https://ambientcg.com/view?id=Metal057A) |
| E01 入口花坛侧缘 | Rico Cilliers 建模、Rob Tuytel 扫描，Fern 02，CC0，免费。整套约 6K 三角面，Blend／glTF／FBX | 选两种剪影作分组实例；裁切叶缘，并检查夜间背光下叶片重叠。 | [Poly Haven](https://polyhaven.com/a/fern_02) |
| E02 入口侧面端景花钵 | Lyskilde，Garden Urn，免费，CC BY 4.0。4,706 三角面、2 材质、5 贴图；原上传格式待核，可下载 glTF 转换档 | 裸钵可复用，花材另选。已经有花坛主体，只考虑边缘端景。登录领取由制作人操作，AI 输入权待核。 | [Sketchfab 商品页](https://sketchfab.com/3d-models/garden-urn-c0c7f5fa24704a23b0f3cbdd689b8176) |
| E03 入口通向主街的铺装边带 | Rob Tuytel，Cobblestone Floor 08，CC0，免费。2 m 宽，1K–8K PBR | 圆磨的小石和轻苔适合路边；广场中部仍按既定拼花排布。湿态用同一表面的粗糙度变化。 | [Poly Haven](https://polyhaven.com/a/cobblestone_floor_08) |
| M01 暮光大街支巷石路 | ambientCG，Paving Stones 036，CC0，免费。1K–8K JPG／PNG，含基色、法线、粗糙度、位移、AO | 深色苔缝仅考虑次要边缘。官方未给有效实尺，入选后用路宽与石块实样校准。 | [ambientCG](https://ambientcg.com/view?id=PavingStones036) |
| M02 摊亭侧面木作 | Rob Tuytel，Brown Planks 04，CC0，免费。1 m 宽、1K–8K PBR | 搭接板和钉头适合摊亭立面；控制明度，使中文店招突出。 | [Poly Haven](https://polyhaven.com/a/brown_planks_04) |
| M03 暮光大街重复路灯 | mohizghafoor0，STREET LAMP，免费，CC BY 4.0。1,716 三角面、2 材质、0 贴图；原上传格式待核，可取 glTF 转换档 | 古典灯头可作几何候选。需在 Blender 重配金属、玻璃和灯芯，再测批量摆放。登录领取由制作人操作，AI 输入权待核。 | [Sketchfab 商品页](https://sketchfab.com/3d-models/street-lamp-16aeec19292a448ebc69ffbda538be0b) |
| L01 环湖木栈道面层 | ambientCG，Planks 033 A，CC0，免费。1K–8K JPG／PNG PBR，含螺钉金属度 | 依实际板宽校准木纹与螺钉，保留板厚、立边和栏杆几何；检查夜间暖光下的掠射高光。 | [ambientCG](https://ambientcg.com/view?id=Planks033A) |
| L02 湖岸自然转角 | Kless Gyzen，Rock Moss Set 02，CC0，免费。整套约 58K 三角面、宽约 8.3 m，Blend／glTF／FBX | 先选两三块形体，按干湿交界校色和简化，再用旋转与尺度变化减少重复。 | [Poly Haven](https://polyhaven.com/a/rock_moss_set_02) |
| L03 环湖休息长椅 | Quixel Megascans，Urban European Park Bench Wood Medium 01。Fab Standard，Personal 与 Professional 均为 USD 0.00，商品标明允许 AI 使用。FBX／glTF，约 1.80 m 长，分档面数待核 | 木座面与铁脚适合临水休息区。由制作人按商品页操作领取；下载后查 LOD、座高和纹理，再决定是否替代现有座椅。 | [Fab 商品页](https://www.fab.com/listings/76bbd18d-3f97-4edc-a25d-79e0b6f2d238?lang=en) |
| L04 湖岸夜间反射校样 | Greg Zaal 摄影、Jarod Guest 处理，Lakeside Night，CC0，免费。EXR／HDR，1K–24K，标注 12 EV | 先用 1K 检查木扶手和水面的夜间反射；保留定稿中的摩天轮、雾层和湖岸轮廓。 | [Poly Haven](https://polyhaven.com/a/lakeside_night) |

商品页与下载数据冲突时，以实际交付文件复核并注明差异。两件 Sketchfab 候选的公开标签未见 NoAI，当前均预留常规本地加工。路灯的官方数据列出零贴图；未来领取时按此准备材质工作。[路灯数据](https://api.sketchfab.com/v3/models/16aeec19292a448ebc69ffbda538be0b) · [花钵数据](https://api.sketchfab.com/v3/models/c0c7f5fa24704a23b0f3cbdd689b8176) · [长椅数据](https://www.fab.com/i/listings/76bbd18d-3f97-4edc-a25d-79e0b6f2d238)

## 获取、派生与使用记录

获取时沿用上表编号，在此追加一行。候选表记录的为拟用位置，只有交付件确实出现在对应场景后才填实际使用位置。署名与许可凭证随源文件保留；在导出包、私有协作仓库、公开游戏或审核服务中分享时，按各自的授权分别处理。

| 编号／获取日期 | 来源与授权记录 | 原文件及规格 | Blender／运行派生、优化与哈希 | 实际使用位置、审核与回退 |
| --- | --- | --- | --- | --- |
| G01 · 2026-12-02，执行团队取得 | Rob Tuytel / Poly Haven，免费匿名获取，CC0 1.0。[原始下载地址、版本、授权与文件校验](output/507-ART-001-material-study/source/white_sandstone_blocks_02/source.json) | 同一 2 × 2 m 材质的基色、OpenGL 法线及粗糙度，3 张 1024 × 1024 PNG，共 4,595,864 字节 | 两塔弧墙共享材质，按实尺调 UV、错开两塔相位，法线强度 0.55。[编辑副本](output/507-ART-001-material-study/gate-tower-sandstone.blend) · [试片 GLB](output/507-ART-001-material-study/gate-tower-sandstone.glb)；SHA-256 `d770655c49fbcd868dd5ca8bdb8204e87b8925f70d2f9aa82debb4d3bb1f86d6` | 仅用于 507-ART-001 独立双塔外墙试片。原送审门楼和冻结 v5 均可独立打开。 |

每笔取得还应记下经办人、下载版本／日期、价格、必要的领取凭证和本地位置。付费凭证仅留受控位置。后续更换版本时保留旧行，以便从运行文件追溯到原授权。

**G01 实机选材结论。** 入口远景里，新砂岩在暖灯侧照下有清楚的石缘；走近西塔，薄而密的石缝和破碎边角与平整、规整的窗套割裂。艺术执行建议保留原送审石灰岩，将砂岩仅留作表面风化研究。两版建筑独立网格均为 160,608 三角面，四组固定构图的全场 draw call 和三角数逐组相同。试片多一套材质和三张纹理，GLB 增加 4,983,748 字节（约 4.75 MiB）。本次未重测连续移动帧率。其余 11 项均为调研候选，获取日期、派生版本和实机使用位置仍为空。[昼夜远近对照图](output/507-ART-001-material-study/runtime/gate-stone-comparison.jpg) · [实机条件及数据](output/507-ART-001-material-study/runtime/实机样片.md)

试片 B 的东塔另有一个三角面的 UV 面积在重新定标后降为零。原面 UV 已接近共线。B 仅留作可复查的研究样片；若以后复用该局部，应重新展开那一面并复查切线空间法线。[Blender 质检与原面坐标](output/507-ART-001-material-study/verification.json)
