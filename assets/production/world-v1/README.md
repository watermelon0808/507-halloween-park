# 连续世界 1.0 制作工程

2026年11月13日。此目录保存新世界的实际 Blender 源文件。用户已同意按连续总平面开始制作；模型与整体画面仍处于审阅阶段，不能作为已获美术批准的正式1.0发布。

`master/world-v1-lighting-r4.blend` 是当前总装审阅场景。`tools/build-world-v1-master.py` 读取各包的冻结来源；照明工具和 `tools/world-v1-correct-master-r4.py` 再制作独立灯具、山墙与候乘铺面修正包。对应报告记录输入哈希与实际图片。首轮本机总装和R3汇总可重新生成，Git排除这两个汇总副本；当前组件源和R4总装纳入备份。总装使用实际模型，不用概念图当场景背景。

| 源包 | 作用 |
| --- | --- |
| terrain/editable.blend | 已核对道路、桥洞、水深与分层承托的地形基线 |
| terrain/editable-visual-v2.blend | 保留承托顶点，细化草土岩材质和浮岛岩层 |
| landscape/editable.blend | 公共水岸与路边的植物簇，使用有来源记录的实拍植物 |
| regions/common/editable.blend | 开放主街、入口、商铺、市集、铺装、花床与街具 |
| regions/sky、ocean、underground、forest、academy、ancient、anime | 七个不同环境的可编辑建筑与场景，各自含布局、碰撞、灯位和交互标记 |
| common/rides-editable.blend | 四项设施、实际座位与眼位、门铰链和压杆、原生运动动画 |
| vfx/editable.blend | 元素载体、符纹和烟花发射架；轨迹、粒子与时间同步由游戏引擎负责 |
| practicals/editable.blend | 实际灯具与运动绑定；和总装修订稿、运行灯位、灯柱碰撞采用同源数据 |
| corrections/editable.blend | 六处山墙、四处浅铺面与透光下照构件；原组件及R3总装保留 |
| festival/editable.blend | 万圣节主街、立面、候乘与区域到达处布景，含夜间幽灵和蝙蝠模板 |
| icons/editable.blend | 公共区及七区的八处主题地标；保留隐藏雕刻依赖集合和独立动画枢轴 |

运行模型在 `assets/world-v1`，世界资源表在 `world.json`。所有 GLB 已输出为世界坐标 X、H、−N，导入时不再按园区原点移动或缩放。源照片、作者、许可与V2原件保留；衍生贴图只用于浏览器传输，不能覆盖源照片。

四设施座位表位于 `assets/world-v1/rides/layout.json`：每0.125秒采样实际髋、脚、眼与旋转。摩天轮、木马、海盗船原生42秒，过山车90秒双圈，车速随轨道高低变化。上下客使用实际平台与路径；未列为可登乘的高处座位不接受入口直接登乘。

重建工具会明确报错，不以旧模型替代缺失资源。总装图片与浏览器实测是两类证据，须分别标注；脚本运行成功、面数增加或协议测试通过都不能代替美术审阅和真人试玩。

万圣节布景与地标后来作为独立组件接入1.0-dev；原R4总装继续保留，不含这两批后加组件。当前新增组件的28张实际日夜图位于 `public/world-v1-festival-review.html`，其中街景图带环境，地标图是独立模型审阅。合并后的实际浏览器画面另有截图与验证记录，不能把三者混为同一份总装成果。详见 [本轮说明](../../../docs/1.0万圣节氛围与主题地标.md)。

后续昼夜替换以 [seasonal/editable.blend](seasonal/editable.blend) 作为新布景源，运行包替换原 festival 与 icons，旧源和旧图继续保留。当前昼夜图入口为 `public/world-v1-seasonal-review.html`，旧28图页已标为历史稿；该组件仍不等于重新制作了R4整园总装。人物、镜头、灯光稳定修正与验证范围见 [本轮说明](../../../docs/1.0昼夜布景与移动稳定修正.md)。
