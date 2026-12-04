# 技术架构与选型

以下为 2026 年 12 月 2 日交接盘点。三条运行线各自有版本、用途和证据。

| 运行线 | 入口 | 边界与用途 |
| --- | --- | --- |
| v5 主园区 | `npm run map:v5` · `127.0.0.1:8898` · [页面](../public/main-park-v5.html) | 回环静态服务和独立 WebGL2 场景。提供漫游、固定机位、昼夜切换、设施动画和自动湖秀 |
| 本地联机玩法 | `node world-v1-server.mjs` · 默认端口 8790 · [页面](../public/world-v1.html) | ES module 客户端、房间服务、世界目录和既有玩法。默认主园区范围。开发配置上限 50 人 |
| 线上玩法 | `denghaonan.cn` · 构建 `20261130-MAIN-16B-PLAY` | 独立生产构建。只读 HTTP 返回主园区与 20 人房间配置 |
| 0.17 历史版 | `npm start` · [历史服务](../server.mjs) | 保留原系统与资产。README 中的旧房间规模和内容清单属于该历史线 |

8898 为旧预览书签提供兼容入口，输入 `/public/world-v1.html` 也会收到独立地图页。只有相应的玩法服务才提供世界接口和 WebSocket。自动回归对预览入口和旧资源隔离有测试。 [预览服务](../tools/serve-main-park-v5.mjs) · [回归](../tests/main-park-v5-preview.test.mjs)

## 独立地图渲染

- Three.js 0.186.1，WebGL2，GLTFLoader 与 Meshopt 解码，ACES 色调映射。场景用分组切换昼夜布景，PMREM 环境光、方向光阴影、局部灯池支撑近景。后处理为 RenderPass、Bloom、OutputPass。使用相同机位校验昼夜。 [装配代码](../src/main-park-v5/map.js) · [昼夜与雾](../src/main-park-v5/atmosphere.js)
- 入口到湖前的地形、路网、铺装、桥岸、部件和灯串使用实体网格，重复小件合批或实例化。铺装湿度通过 PBR 参数和局部颜色变化实现。栈道的三维净宽已实测，运行坐标为 X 向东、Y 向上、负 Z 向北，单位为米。 [地面](../src/main-park-v5/grounds.js) · [落位与哈希](../assets/world-v1/main-park-v5/layout.json)
- 湖面平面反射目标 512×320，约 80 米范围启用并渐退。换装室镜面使用 768×480 的独立反射。在局部增加水雾、低雾、剪影灯带。远湖、贴水雾和亮面可独立观察。 [湖面](../src/main-park-v5/grounds.js) · [室内镜面](../src/main-park-v5/atelier-interior.js)
- 五台入场设施由 GLB 动画和 Three.js AnimationMixer 播放。空岛、锁链、龙、飞行环、月幕水幕、喷泉、舞台灯束和烟花各有运行时逻辑。v5 的 BOSS 是有蒙皮资产的静态展示，当前无人物控制、碰撞或玩法连接。 [设施](../src/main-park-v5/attractions.js) · [夜秀](../src/main-park-v5/lake-festival.js)

## 玩法运行线

- Node.js 原生 ES module 和 HTTP，静态资源、世界目录及房间公开信息由服务端提供。使用 `ws` 8.22.2，服务端权威逻辑 20 Hz，客户端做输入预测、校正和插值。房间首位进入者成为房主，昵称与造型有独立身份处理。开发版近 50 米进行完整快照更新，50 至 100 米降到约 5 Hz，远距离用摘要。
- 地形采样、乘坐状态、角色动作、元素伤害、房间内小游戏和经济分别有逻辑模块。钱包使用 Node SQLite，可按本地或部署配置选用持久路径，部分环境回退至内存。角色 GLB 蒙皮、动画混合与手部 IK 要结合真实浏览器动作验收。 [服务端](../world-v1-server.mjs) · [世界规则](../src/world-v1/game-rules.js) · [同步](../src/world-v1/player-wire.js) · [钱包](../src/world-v1/park-wallet-store.mjs)
- 依难度和距离流式加载场景，常用材质支持预热、压缩派生、有限阴影与灯池、距离材质和倒影质量切换。独立火球使用 GLSL、命中贴花和热扭曲，元素网络与数值仍使用世界逻辑。 [运行场景](../src/world-v1/scene.js) · [后处理](../src/park-rendering.js)
- 私有 GitHub 保存开发快照，Git LFS 管理模型、图和可编辑母本。生产由阿里云主机同步候选、预检、活动版本切换及回退。制作人明确要求上线时才可发布。 [生产流程](../deploy/aliyun/README.md) · [v5 GitHub 快照](https://github.com/watermelon0808/507-halloween-park/tree/checkpoint/v5-main-map-20261202)

## 核验边界

Unreal Editor 已装且能连接本机 MCP 官方 HTTP 端点。当前交付框架是浏览器 Three.js，从 Blender 导出 GLB。引擎迁移属于需要单独评审的路线决策。现有性能依据含桌面显卡和模拟房间两类证据。真实公网并发、移动端帧时、搭载新版角色或全套设施后的综合表现等总监确定要求后再验。

## 2026-12-03 运行状态补充
本机正常人物入口8944，build=20261203-507-004-R1。6米BOSS和新台尚未接入普通游戏，当前显示旧台及偏位纪念像。独立v5继续作结构参考。生产更新由监督聊天接管。[最新技术交接](DEEPSEEK_HANDOFF_20261203.md)
