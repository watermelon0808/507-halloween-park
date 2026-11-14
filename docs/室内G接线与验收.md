# 室内 G 功能稿接线与验收

当前批次完成真实进出路径和室内玩法的功能稿，尚未完成全园室内美术精修，也没有用户视觉批准。模型、门洞、楼梯与物理已冻结；运行时接线和浏览器验收由主任务负责。

## 冻结入口

- `assets/production/world-v1/interiors-g/frozen.json`：8 个分区家具包、6 个原建筑衍生包及其源/运行文件哈希。
- `layout.json`：全部房间、道具位置、驻点、原生节点、碰撞与步面。
- `patches.json`：按 `oldAssetId` 替换完整原包的 URL、碰撞、步面和昼夜节点。不能把新内室叠进旧实心门墙。
- `verified-rooms.json`：已通过的 54 个地点和真实路线采样。
- `route-verification.json`：54 个地点的白天/夜晚入门、操作点、NPC 驻点和原路退出。
- `stairs-verification.json`：166 个昼夜楼层记录，每项同时包含上楼和下楼。

最终可编辑源为 `editable-interiors-g-reviewed.blend`，SHA-256 为 `8582536cb8c3fb4b70669a5e3cb6332f7f012a93374a7deb2563460645643219`。两份物理报告均对应此源。

计数采用实际空间：38 个新运营室内房间/大厅，归并同栋楼层和机场两翼后为 31 个建筑单元；另有 16 处开放服务棚。原 F 七间活动室保留，总计 61 个运营地点。这不表示新建了 38 栋楼，也不表示 61 种互不复用的玩法。

## 独立规则接口

`src/world-v1/indoor-games-g.js` 提供：

```js
createIndoorGamesG(time, {rooms});
interactIndoorGameG(state, interactionId, player, {time});
advanceIndoorGamesG(state, {time, players: Map, elementHits: []});
publicIndoorGamesG(state, playerId, time);
```

机关状态保存在服务端 `playerId:roomId` 私有 Map 中。交互 ID 为 `indoor-g:<roomId>:<operation>`。操作需要真实步行进入房间并靠近实物，先产生准备、接触和收势动作，达到 `effectAt` 才提交结果。退出、起飞、传送或离开房间会中止未完成操作。完成事件为 `indoor-g-complete`，纪念章 ID 为 `indoor-g-<roomId>`，可重玩。

元素只能由共享战斗模块的实际 `elementHits` 推进；私有目标形如 `indoor-g-target:<roomId>:core`，包含 `ownerId`。不要用客户端自报命中、站在范围内或持续射线代替火球接触。

公共返回对象具有 `rooms / games / interactions / targets / heldProp`。其中游戏信息只发给本人；`placedProp`、答案、音序、榫片解、检查点和机关进度不向其他玩家广播。静态房间表已在世界定义中，网络投影可以省去每帧重复房间表。

动作使用共享 `createWorldAction`，语义字段包括 `indoorGRoomId / indoorOperation / heldProp / hand / origin / target / effectAt`。View 的锤子读取玩家权威动作时间，不读取服务端私有 `pending`。

## 视图与持物

`loadIndoorGamesGView({stage, world, onNote, onError})` 按 `world.indoorGamesG.assetIds` 懒加载八个分区包，先加载公共区。进入新区域前可等待 `ensureRegion(regionId)`，再预热材质。

```js
view.update(dt, time, {
  player,
  indoorGamesG: player.indoorGamesG,
  remotePlayers
});
view.getHandWorldTargets(playerId);
```

手位返回世界坐标的 `THREE.Vector3`，只含 `left / right`。第三人称需由实际 avatar 根做 `worldToLocal`，第一人称需由相机做同样转换，避免侧走和自由视角造成双重旋转。接取道具由桌面过渡到手中；邮袋、灯笼使用单手，其余物品可以双手持握。施法时空出右手。交付实物保留在本人的交接台，不立即跳回货架。

其他玩家只需要白名单字段 `indoorGHeld: {roomId, kind, index, pickedAt}`，加公开位置、朝向和动作。View 克隆对应房间真实 Blender 持物模板，不需要传私有机关状态，也不创建简模 NPC。

## 物理与资源处理

原始 17 个 Blender 源已只读盘点，保存在 `source-inventory.json`。六个完整建筑衍生包来自不可变原源，实际切除了遮门墙、假窗后隔板和旧楼板洞口；旧物理相应删除或分段。主街原有的 25 组 GPU 植物实例保留。

小店使用窄柜台和沿墙书柜，为真实折返楼梯留出净空。动漫西塔楼梯井在后左侧，悬空馆楼梯在中间，避开原三栋相交建筑；悬空馆可沿东塔六层楼梯、真实侧门与桥梁抵达。天空观测室可从前方旋梯、上层桥和柱间入口进入。没有用推门传送掩盖断路。

开放棚的路径验证覆盖现有接路最后约 15 米、全部操作区和返回。旧长途接路的个别采样点被后来 F 街具占用，未声称整段通过；新地图入口应采用已验路线的安全首点。已知旧点包括海国 `340,-99` 的街边花槽、天空 `93,-831` 的后柜台，以及旧古都长路中的台阶高差。

## 已验证与待办

规则与真实 GLB 视图测试共 14 项，通过私有命中隔离、动作接触时机、强制传送中断、错误操作、重玩、元素组合、真实持物、世界手位、旋转根转换及远端持物清除。这里不代替真实浏览器、20 台设备或整园帧率验收。

`render-index.json` 的 16 张图是 3306 源对应运行 GLB 导入 Blender 后的真实日夜审查图，采用明确的审查灯光，不是游戏截图。最终源又修了无碰撞道具细节，保留独立的新哈希，没有把旧图改称新源效果或美术通过。

已目视发现并保留的美术待办：入口首组相机被旧挂披风遮挡；学院阅读翼和海国大厅仍空，需沿墙书架、坐席、挂画与运营道具；悬空馆视线被楼梯和既有结构挡住操作台；多数工作台仍使用共享家具语言，各区材质、轮廓、陈设与局部灯需继续拉开。后续调整应在新版本中保留已验净空，再重新检查入口和所有楼层。当前不能称为完整精修或电影级画质。
