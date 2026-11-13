# World 1.0 特效载体与独立检查

这是新1.0模块的实际制作稿，尚未获得视觉批准，也未接入原0.17游戏。

`editable.blend`保留原始组件和预览摆放；`assets/world-v1/vfx.glb`包含火焰/水流曲面、雷电分段、冰晶、实体符文环和五管发射架。发射管有真实开口和壁厚。发射架源组件分别保留，运行导出按三个材质合批。曲面的运行着色器、烟花轨迹和粒子属于引擎效果。

发射架木材复用已核验的 Poly Haven `wood_planks`，作者 Amal Kumar，CC0。原2K照片与作者记录保留在 `assets/production/entrance-lake-v2/textures/`；本包使用内嵌512像素副本。其余几何和表面参数在本地Blender制作。普通Blender及导出器元数据保留。

独立查看入口为 `dev/world-v1-vfx/index.html`，需由项目根目录的静态HTTP服务打开；它不连接游戏服务器。页面提供三档质量、确定时刻采样、五种技能、真实鼠标转向和WASD移动起点。浏览器检查截图及报告位于 `output/playwright/world-v1-vfx/`。

## 集成接口

```js
import {createWorldEffects, ELEMENT_TIMINGS} from './effects.js';
const fx = createWorldEffects(scene, {quality:'high', reducedMotion:false});
await fx.loadArt();
fx.fireworks({id:'show-1',startAt:serverSeconds,seed:'shared-seed',
  position:{x:0,y:0,z:0},span:230,duration:38});
for (const position of fx.getLaunchSites()) fx.placeLauncher(position);
// 每帧：time与玩家action合同处于同一绝对秒时钟。
fx.update(serverSeconds, {camera,viewportHeight:renderer.domElement.height});
```

烟花中心由`position`给出，`span`限制在150至300米，五个真实发射点由`getLaunchSites()`返回。每次演出预先生成固定seed的升空彗星、球壳、柳枝金雨、延时二次爆发与下坠余烬。渲染按绝对时刻求值，不依赖帧率积分；迟加入或跳帧不会重放已经过去的发射。

`cast`接收`id, actorId, element, startAt, effectAt, recoverAt, endAt, position, direction`，支持`getOrigin/getDirection`逐帧采样和2至60米`range`。五元素为`fire/water/lightning/ice/shadow`。必须保留非零蓄能、执行和恢复时段；冰/暗影只提供新时序建议，旧服务器合同没有被本模块改写。

`aim({actionId,direction,position?,seq?})`更新定向。`impact({id,actionId,element,position,startAt,normal?})`只响应确认的命中事件；有表面法线时，火星向表面外侧散开。未命中时不会伪造命中爆点。`cancelActor(actorId,actionId?)`用于强制移动或取消，`reset()`清空场景时钟与事件缓存，`dispose()`释放本模块资源。

`prewarm(renderer,camera)`预编译材质。三档都为至少20个施法保留池；降档减少火星、尾迹和冰晶数量。动态灯为零，无全屏闪白、自动镜头震动或后处理依赖。`reducedMotion`降低亮度，保持可辨认的技能过程。

本次验证是单本机浏览器和合成特效并发检查。它没有验收20台真实设备、联机事件、人物骨骼手部对齐、场景遮挡/碰撞、完整世界的帧率或最终视觉批准。后续由1.0主场景集成时继续检查这些项目。
