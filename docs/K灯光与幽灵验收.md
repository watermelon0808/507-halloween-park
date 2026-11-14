# K 灯光与幽灵验收

2026年11月15日，`20261115K` 本地制作检查点。当前已实际运行 runtime-05 幽灵、K02 灯具修订及压缩交付包：灯笼店同位日夜对照中铜环恢复可读，幽灵跟拍中保留三维体积并呈现透明和尾形变化。入园及fresh八区巡查各自记录窗口内，页面、控制台和 HTTP 错误为0；跟拍另录页面与控制台错误为0。K 固定入口尚待冻结后补充，用户美术批准、全园画质及正式发布均未完成。

本次更新只整理现有证据、目视已有截图并做只读元数据检查，没有重新运行游戏、Blender 或 GPU。前期 raw 草稿的观察和限制保留在下文；旧报告中的待验字段没有倒改。

## 改动范围

六家 H2 店铺保留原 Blender 灯体、灯位、发光贴图、材质发光基准和全局曝光。运行时点光校准从 `0.4` 调为 `0.12`，对明确命名的实体灯罩材质，在距点光 `0.65～0.95` 米之间平滑恢复点光反射，抑制灯罩贴近自身点光产生的近场白块。两份公共灯位表各去除六条已拆除旧灯体的残留记录，是同六处旧灯位的两份记录，不能算作十二盏独立灯。

K02 随后把相同近场响应扩展到六店的指定铜材，以及公共入口和七区共八组街灯的指定玻璃／金属材质；保留点光功率、发光色比、材质贴图、金属度、粗糙度和全局曝光。见[初轮灯光守恒证据](../assets/production/world-v1/lighting-k-01/verification-report-final.json)及[K02修订证据](../assets/production/world-v1/lighting-k-02/verification-report.json)。

幽灵使用独立 `pearl-04` 压缩 Blender 源，包含八种环境模板和一个导航模板，共九个闭合三维身体、十八个身体与面部绘制批次。身体为 unlit 半透明材质、法线柔边和尾部顶点渐隐；眼睛和嘴是实际立体网格，不新增实时点光。五个原生 morph 负责加速拖尾、左右转向、减速回弹及轻微呼吸，更新实例权重，不逐帧改写顶点或拉伸整个头部。

原生跟拍仍显实白后，独立 runtime-05 将身体有效不透明度从 `0.46` 降至 `0.30`，面部从 `0.82` 降至 `0.70`，柔边指数从 `0.38` 调至 `0.60`。五形态、运动过渡和 `pearl-04` 源／GLB保持原样，修订以[完整前后文件和SHA](../assets/production/world-v1/ghost-refinement-k/runtime-05/migration-patch.json)单独接链；没有改写旧源报告。

## CPU 与 Blender 证据

| 证据 | 实际结果 | 范围限制 |
| --- | --- | --- |
| 灯光 CPU | 初轮六包24项材质契约核对，相关22/22、J继承8/8通过；K02专项23/23通过。携带灯笼材质克隆、原shader身份、指定材质作用范围和未改源均有检查。 | CPU构造shader和数值守恒不等于最终像素验收。 |
| 幽灵实际 GLB／控制器 | pearl-04专项及既有回归原为30/30；runtime-05新增透明度检查后31/31通过。九个身体边界边为0；每个身体1921个头部顶点在五形态及受测组合中位移为0。独立形态、64行实例纹理预分配、转向互斥、30／60／120 FPS响应一致性、减速回弹和减少动态设置有检查。 | 这些是指定模型与控制器检查，不是全园完整回归或实际设备性能统计。 |
| Blender 复开／源图 | 压缩源实际复开，五形态从 Basis 独立建立、默认权重为0；九个身体闭合且体积为正。静止、拉长、转向、家族及部分真实 J 街景背景共五张源预览保留。 | 固定形态和临时预览节点不能替代实时运动、WebGL编译和透明排序。 |
| 压缩交付 | 五份K包逐bufferView解码／复制字节、其余glTF JSON语义、gzip正文及38份外链原始图片均核对；原始作者包保留。 | 清单映射和CPU守恒不能证明五包的全部玩法都已在压缩版实走。 |

原始证据：[灯光22项](../output/K-lighting-related-final.tap)、[J继承8项](../output/K-j06-lineage-targeted-01.tap)、[K02专项](../output/K02-lighting-targeted-02.tap)、[runtime-05的31项](../assets/production/world-v1/ghost-refinement-k/runtime-05/tests.tap)、[精确重放与四个负例](../assets/production/world-v1/ghost-refinement-k/runtime-05/verification-report.json)、[实际GLB审计](../output/ghost-refinement-k/cpu-verification-pearl-04.json)、[实际Blender复开](../assets/production/world-v1/ghost-refinement-k/pearl-04/source-reopen-proof.json)及[压缩逐字节核验](../output/K-delivery-lossless-strict-verification.json)。这些不同范围的通过数没有合计成一轮全回归。

## 当前实际浏览器观察

[最终入园记录](../output/K-final-native-boot.txt)确认实际目录使用 `k-delivery-01`，两条幽灵路径均已加载；诊断为9个 refined 模板、9个 morph part、18批、0个幽灵实时灯。该记录的页面错误、控制台错误及 HTTP ≥400 列表为空。CLI另有一条 `X4122` 浮点精度警告，不能写成零警告。脚本耗时包含入园与夜景切换，不作为首载基准。

原生 W 行走、鼠标拖动和房主日夜按钮产生[同位对照记录](../output/K-final-paper-fixture-native.txt)。[最终夜景](../output/playwright/K-final-paper-fixture-night.png)和[最终日景](../output/playwright/K-final-paper-fixture-day.png)使用相同玩家位置与观察方向：灯罩外围铜环可与发光中心区分，木纹仍可读；夜景右侧幽灵能透出后方结构。灯芯和字牌仍保留高亮，这只能支持该处近景修订，不能概括为全园所有灯具都已不过曝。

随后以正常缓存fresh reload进行[八区夜景巡查](../output/K-final-lighting-tour-native.txt)，通过真实地图目的地按钮到达、等待相应街灯包加载，再用鼠标观察并截图。公共区、天空、海洋、地心、森林、学院、古都和动漫区的实际玻璃材质均读到 `emissiveIntensity:0.63` 及 `fixtureSelfLight:0.65:0.95`。这次完整巡查窗口的页面错误、控制台错误、请求失败及 HTTP ≥400 均为0，保留唯一的 `X4122` 精度警告。早前长会话中的缓存写失败在此轮未复现，不能据此抹去旧log或推断故障已永久消失。地图到达与灯具巡查不等于已连续步行走通各区或完成全部玩法。

[最终动态摘要](../output/K-final-ghost-native-summary.json)来自[实际rAF采样记录](../output/K-final-ghost-native-motion.txt)：1000帧、19.5535秒，九个身体均读取到不透明度 `0.30`、`transparent:true`、`FrontSide`、`depthWrite:false`及5个morph。33个受测实例槽中观察到全部五个通道变化；页面与控制台错误列表为空。导航幽灵本次为 `destination-beacon`，不据此宣称走完导航路线。

八张实际鼠标跟拍截图保留了轮廓和尾形变化，可复核[近身经过](../output/playwright/K-final-ghost-native-pass-1.png)、[转向取景](../output/playwright/K-final-ghost-native-pass-5.png)及[另一方向取景](../output/playwright/K-final-ghost-native-pass-7.png)。该过程没有注入运动、相机、时间、场景或玩家状态。流式加载会重排实例索引，八张图也不保证始终是同一演员；因此不从槽索引推导速度、轨迹连续性或FPS，更不引用此前无效的极端速度估计。头部不受五形态拉伸的精确结论仍来自模型顶点和控制器检查。

限定范围已归档为[灯光原生验收](../output/K-native-lighting-verification.json)和[幽灵原生验收](../output/K-native-ghost-verification.json)。同轮[天空室内检查](../output/K-native-sky-interior-verification.json)只覆盖地图到达、实际走过修复桥段、到控制台并开始配方进入原料阶段；[动漫室内检查](../output/K-native-anime-interior-verification.json)只覆盖入门、变更的一楼楼梯上到8.08米再下到4.08米，以及按E开始制纸，没有声称十二层全部游玩或完成配方。[本地封口记录](../output/K-native-local-seal.json)只把两处待验标记改为false，保留被测世界、最终世界及运行源码SHA；这些有限范围的通过不扩大为全园验收。

## 前期记录与撤回保留

初稿只掌握 raw 入园、灯笼店静态日夜对照、30项CPU及五张源图，所以当时把原生运动与压缩列为待验。其[raw入园记录](../output/K-raw-native-boot.txt)、[raw近景](../output/K-paper-fixture-native.txt)及原图继续保留；不能用后续结果改写当时的证据范围。初次入口约37 FPS、3906次绘制调用只是一次统计，不作为当前性能结论。

`pearl-03` 曾因作者脚本继承已激活的shape key混合而出现异常长尾，旧的宽松CPU通过结论已撤回。原源、失败图和[独立形态负例](../output/K-ghost-pearl-03-negative-independent-morph.log)保留；`pearl-04` 修正后才接入，runtime-05没有重写它。K02之前的铜环发白图也作为返工依据保留。

源预览五张PNG和两份无嵌入图片GLB的[既有元数据检查](../assets/production/world-v1/ghost-refinement-k/pearl-04/metadata-hygiene.json)继续保留。本轮通过本机8765服务只读检查审计快照内38张 `output/playwright/K-*.png`，服务旗标为0、未确认AI专属字段；PNG chunk／CRC及前后SHA核对均未改图。见[完整审计](../output/K-browser-metadata-audit.json)与[块审查摘要](../output/K-browser-metadata-review.json)。普通元数据、原像素和失败图保留；没有统计改写、像素处理或秘密水印去除结论。

本地稳定入口已切换为[20261115K](http://127.0.0.1:8796/public/world-v1.html?room=CLASS507&v=20261115K)，也可双击项目内“启动本地1.0测试.cmd”。本轮982项自动检查通过，767个运行文件独立冻结；冻结后的8796服务再次实际入园，九个幽灵身体透明度0.30、五形态及街灯0.63发光均与实测工作区一致。见[完整回归](../output/K-all-regression-02.tap)、[冻结清单](../output/world-v1-K-freeze.json)及[稳定入口核验](../output/K-local-activation.json)。冻结J保留，K尚未发布公网；全园最终美术仍未验收。

## 尚未完成

- 全园灯具、透明物重叠、不同方向近看和完整场景帧间隔仍需扩大验收。33个实例槽的动态变化不等于逐演员速度／轨迹连续性测量。
- 完整导航路线、100名真实角色巡游、其他三份压缩包的完整玩法及七区流程按各自证据验收，本稿不代替这些检查。

本次正文的[最终Layer A检查](../output/K-final-reader-hygiene.json)为0项可疑字符，未做统计重写；首次记录保留在[原检查报告](../output/K-reader-hygiene.json)。

本记录不授予用户美术批准，不代表全园最终画质、正式1.0、公网或多设备验收完成。
