# 主入口至湖畔：Blender整体日夜样板

本目录保留原始Blender美术定样场景。用户于2026-11-12明确要求将新场景应用游戏，0.12据此接入派生实时模型、材质与灯光；最终美术仍在体验审阅中。下列六张图仍是Blender离线渲染，不能当作浏览器实机截图。

## 先看这六张图

三组图片均为同一场景、同一机位的日夜对照，分辨率1920×1080：

- `entrance-day.png` / `entrance-night.png`：从入口看主街、湖岸与对岸庄园。
- `lakeshore-day.png` / `lakeshore-night.png`：从近岸看水面、钟楼、庄园及设施轮廓。
- `overview-day.png` / `overview-night.png`：俯瞰入口、四座设施与湖岸的整体关系。

## 可编辑源文件

打开 `entrance-lake-v1.blend`，场景选择器中有 `DAY_Overall` 和 `NIGHT_Overall`。模型共用，灯光和环境分别设置。摄像机有 `CAM_entrance`、`CAM_lakeshore`、`CAM_overview`；保存时默认选择入口机位。

总场景已包含三个制作包和已定方向的路灯样件，纹理打包在Blender文件中：

| 内容 | 制作包或集合 |
| --- | --- |
| 石拱入口与实体园名、四间店屋、钟楼、厚窗庄园 | `architecture-v1/architecture-v1.blend` 的 `ASSET_ARCHITECTURE` |
| 摩天轮、旋转木马、海盗船、过山车，含座位和运动枢轴 | `rides-v1/rides-v1.blend` 的 `ASSET_RIDES` |
| 分枝树木、叶片、蕨灌木、长椅、石瓮、桶、牌架、岸栏和南瓜 | `landscape-v1/landscape-v1.blend` 的 `ASSET_LANDSCAPE` |
| 成组路灯与悬挂灯头 | 复用 `lantern-v1/lantern-v1.blend` 的可编辑构件 |
| 地形、石路、湖底与湖水、驳岸、码头、小桥、灯拱、地被与地面嵌饰 | 总场景内的Blender原生构件 |

坐标沿用园区尺寸，Blender为Z向上；园区坐标 `(x,y,z)` 转为Blender `(x,-z,y)`。湖心底部保持园区原有约9米深的基准。钟楼移到北岸西侧，避免挡住庄园中轴；后续接入时需同步核对装饰碰撞与导览位置。

主街有可辨认的路缘和交通净空，灯具使用共享构件，植物使用共享网格变体。日景采用阴天侧光；夜景采用冷月轮廓、暖色灯池、少量设施灯、局部岸石掠光及湖面反射，保留阴森感和前进方向。

## 制作与复核

主体造型、UV、表面贴图和装配在Blender中完成。源文件、部件包、导出报告与最终场景报告分别保留。初稿经过整体图检查，修正了月亮与吊舱重叠、入口树枝遮挡、湖岸层次不足和夜间轮廓过暗等问题。

总场景用Cycles、AgX和96采样出图。离线渲染的间接光、体积雾和水面效果，后续还需要在浏览器中建立对应效果并检查性能；本次图片不作为实时帧率或20人联机证明。新模型的完整动画周期、第一人称乘坐及碰撞仍需接入后验收。

部件包通过 `GLB` 交换。总场景的离线雾、天空、水面节点由实时系统适配。游戏运行文件为 `assets/park/production-scenery.glb` 与 `assets/park/production-rides.glb`；静态光位、碰撞和纯布局合同由同一导出生成，设施挂接原有运动枢轴和座位。新旧主景在加载成功后替换，原master不被导出流程覆盖。入口出生与回园落点移到新前庭z78。

## 来源与重建

石路使用此前已核验的 Poly Haven / Rob Tuytel `Cobblestone Floor 001` CC0贴图，出处、许可与哈希见 `assets/park/textures/README.md`。其他本次几何和表面图来自本地Blender制作。原录屏保持不变。

在项目根目录使用现有Blender运行 `tools/build-production-scene.py` 可重建总场景，正式出图会检查三个制作包是否齐备。该脚本会覆盖本目录自己生成的样板文件；手工修改源场景后请先另存版本。各制作包也分别保留生成脚本，不能用它们覆盖已手工修改的模型稿。

本轮还核查并安装了 PIXELFX，实测导出火把动画图集。它是可选的像素特效工具；本场景的模型、照明和水面不是由该技能生成或替代。来源与调用范围见 `output/pixelfx-skill-investigation.json`。

游乐节奏已在0.11落实两圈过山车、三次跳楼机和慢项目缩时，见 `docs/0.11试玩说明.md`。0.12继续接入统一动作时序和真正的模型替换，实机结果另存运行版验证记录。
