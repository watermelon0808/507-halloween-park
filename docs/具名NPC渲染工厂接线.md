# 具名NPC渲染工厂接线

`src/world-v1/named-npc-art.js`只负责无脸男、猫咪老师、海格和微翼幼兽的模型、原生动作、挂点、道具及资源清理。服务器仍负责动作阶段、接触验证、纪念品和巡游状态；这份工厂不发网络消息、不改任务进度，也不自己生成替代几何。

## 数据与预载

`world.namedNPCs.characters`沿用已验证的三项岗位定义，每项提供`assetId`及`art`，其中`art`为该角色的`layout.json`完整内容。工厂也接受岗位定义中的`layout`或`world.namedNPCs.layouts[id]`。根节点、动作与挂点都按制作元数据查找，缺失时明确报错。

```js
const art = await loadNamedNPCArt({ stage, world: api.world });
const actor = art.createActor({ id: 'noface', characterId: 'noface' });
stage.scene.add(actor.group);

// 每个动画帧。time与clipAt都使用服务器同步后的绝对秒。
actor.update(dt, { time, state: snapshot.namedNPCs[0] });

// 小兽使用同一个海格GLB中的独立子树。
const cub = art.createActor({
  id: 'hagrid-creature', characterId: 'hagrid', isCreature: true
});
stage.scene.add(cub.group);
```

工厂只加载三份GLB。海格主体与幼兽分别克隆，纸票、点心、饲料模板也不会随主体出现在世界原点。角色最初不可见，第一次有效快照更新后才显示。

现有`stage.load`的通用准备流程会把GLB添加到场景、将动画当作游乐设施播放，并登记建筑遮挡。三份`npc-*`资产应在场景准备函数中走独立的模板缓存分支：保留载入结果和材质贴图，不登记建筑遮挡、不添加游乐设施混合器、不把源模板显示到世界。工厂还会将源`scene`隐藏并从父级移除，防止重复显示；这不能代替清理通用准备流程已登记的建筑遮挡列表。

## 动作与位置

每个角色拥有独立的`SkeletonUtils.clone`骨架和`AnimationMixer`。动作采样由`time - state.clipAt`决定；`holdAt`表示动作内的停留秒数，之后移除此字段即可继续。循环动作按实际原生时长循环，其他动作停在末帧。动作更换和同动作重启使用约0.22秒的原生权重混合。

工厂直接采用快照的`position`和`yaw`。客户端若做网络位置插值，应将插值后的状态传入；不能再在另一个父级重复添加同一份世界坐标。角色原生局部比例和根节点转换保持不变，不能再按包围盒重新居中、缩放或旋转轴向。

服务器的无脸男`offer`、`receive`及未完成的收手阶段会把真实纸票放在右手挂点；`interaction.step === 'received'`后隐藏NPC手中的票。海格递出饲料时使用同样的真实手部挂点。

## 玩家接物与真实接触

```js
const ticket = art.cloneProp('noface', 'ticket');
const treat = art.cloneProp('nyanko', 'treat');
const feed = art.cloneProp('hagrid', 'feed');
playerHandSocket.add(ticket);

const handPosition = actor.getHandPosition(reusableVector);
const handRotation = actor.getHandQuaternion(reusableQuaternion);
const mouthPosition = cub.getMouthPosition(reusableVector);
const headPosition = cub.getHeadPosition(reusableVector);
```

`cloneProp`直接返回可加入场景的`Object3D`，原点位于制作时的握持位置，带`setOpacity(value)`和可重复调用的`dispose()`。未知角色或道具返回`null`。饲料模板中既有软袋，也有五粒独立的`HAGRID_FEED_GRAIN_*`小团；投喂接触应表现为食物到嘴边，不能把整只袋子塞进幼兽身体。

玩家接票和接饲料时，准备阶段应伸空手；只在服务器验证接触后显示玩家持物并隐藏NPC持物。玩家递点心时则从玩家手持开始，接触猫咪嘴边后转交并消失。不能在一开始就在双方手里各显示一份，也不能只播动作就提前显示完成。

工厂提供`getHandPosition`、`getHandQuaternion`、`getHeadPosition`、`getMouthPosition`和`getSocketPosition(name, target)`。不具备的挂点返回`null`。这些坐标来自当前原生骨骼姿态；更新角色动作后，再读取它们用于玩家接物、食物移动和抚摸接触。

## 资源所有权与验证

```js
ticket.dispose();       // 离开玩家手部时
actor.dispose();        // 房间中移除此角色时
art.dispose();          // 整套工厂结束时，含仍存活的角色和道具
```

每个角色和道具有私有材质，巡游透明度不会污染另一位角色或原始资产。几何与贴图由场景资产缓存所有，角色清理只释放自己的混合器、克隆骨架和私有材质。不能在角色离岗时销毁共享几何或贴图。

`tests/world-v1-named-npc-art.test.mjs`实际读取三份GLB，通过Three.js解析、骨架克隆和动作采样检查模型隔离、绝对时间停掌、动作混合、真实挂点、透明度与清理。CPU测试只用PNG尺寸桩完成贴图接口，不替代浏览器中的贴图像素、灯光、接触对齐或帧率验收；本工厂任务没有开启GPU或浏览器。
