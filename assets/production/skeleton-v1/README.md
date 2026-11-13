# 测试骷髅兵刚体模型

本包替换当前统一测试人物，不包含正式二十角色或换装系统。造型处于审阅阶段。可编辑源为 `editable.blend`，游戏模型为 `assets/park/skeleton-soldier.glb`。表面贴图已打包进源文件和 GLB。

主入口只需调用一次 `loadSkeletonArt({renderer})`。每个普通角色创建时，将现有的 `group`、`body`、`head`、`eyes`、四肢对象传给 `registerSkeletonArt(parts,{accent,npc})`，并在角色销毁时调用它返回的解绑函数。四肢对象沿用现有 `upper`、`lower`、`hand` 字段。第一人称只注册双臂，传入 `firstPerson:true`，其余身体字段可为空。

注册会保留原有动画父级、手掌插槽和眼睛网格引用。已在场与后生成的角色都会换上共享模型。单个角色解绑不会释放其他人的几何或材质；整个应用退出时才可调用 `disposeSkeletonArt()`。

动作更新时可调用 `updateSkeletonHands(group,{grip})`。`grip` 为 `0` 时张掌、`1` 时抓握，也可传入 `{left,right}` 分别控制双手。动画调用方负责平滑过渡；本模块只更新该人物的 `Grip` 形态权重。几何和材质共享，左右手及各玩家的权重独立。握圈中心在前臂局部 `(0,-0.305,-0.025)`，适合约四厘米直径的杆，手掌插槽仍为 `(0,-0.305,-0.005)`。张掌与抓握近景为 `hand-open.png`、`hand-grip.png`；抓握图中的横杆仅作离线对照，不在导出模型中。

七个刚体模板分别是 `skeleton-body`、`skeleton-head`、`skeleton-eyes`、`skeleton-upper-arm`、`skeleton-forearm`、`skeleton-thigh`、`skeleton-shin`。坐标为米、正面朝 `-Z`、脚底为零。头部原点为全身高度 `1.745`；上臂长 `0.29`、前臂长 `0.27`，掌心插槽保持 `(0,-0.305,-0.005)`；大腿长 `0.45`、小腿长 `0.4425`。靴和分指手分别归入小腿与前臂模板。

模型有实际布尔凹眼眶、鼻腔、口腔、上下颌、颧弓和五指骨。前后整体与头手近景见同目录四张 PNG；游戏内动作、握柄和视野验证另存浏览器记录。模型导出成功不代表已经获得最终美术批准。

生成工具为 `tools/build-skeleton-art.py`，它会检查源文件哈希。手工修改后请保留新版本，不能用生成脚本覆盖。纹理与网格在本地 Blender 制作，没有下载外部模型。

抓握派生使用 `tools/refine-skeleton-grip.py`，同样先检查源文件哈希。原源和原导出保留为 `editable-before-grip.blend`、`skeleton-before-grip.glb`。头部、身体、上臂和腿的顶点及 UV 已与派生前模型逐项比较；只有前臂手指的开合形态发生变化。
