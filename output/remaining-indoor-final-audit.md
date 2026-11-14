本次核查以冻结 I06 为底：`20261114I`，world SHA256 为 `42524cc7aaf201547bd92b9412a386fe9fd65a6e4c82d2106f048c7790e9ae49`。范围是六栋已重做主街店之外的 48 个 indoorGamesG 房间。K 修复候选另以当前 J 为底，不改已发布 world。

48 间均有实际游戏模型与终点；地面操作点、实际首踏步及楼梯转角的全身通路均通过。没有发现依靠 heldPropScale 或 worktopWidthScale 缩小物件才可用的证据。五处 furnitureScale 小于 1 的字段在当前生成和运行路径中未使用；实际操作桌为 3.4×1.15m，桌面高于地面 1.07m，不能据此要求所有小商亭扩建。全部 NPC 按实际模型完整包络、真实支撑与住户工作路线复核，未发现新的包络碰撞失败。桌后角度能被牌或物件遮挡不等于正面服务视角也失败，本报告不把该现象列为已证实的挡脸缺陷。

确认的两项玩家可见功能缺陷如下，均已制作独立 K 候选，仍待源图和浏览器原生验证。

| 房间 | 实际尺寸与模型证据 | 原缺陷及玩家影响 | 独立修复候选 |
|---|---|---|---|
| `service-sky-wind-tea` | 18×14×8m 开放茶座；桌 3.4×1.15m；Boh 模型高 1.503398m、完整直径 1.525149m；原桥面净宽 3.2m | 地图点 `(52,100,-787)` 本身落地，但 H08 实栏杆挡住首段。原 life-sky GLB 的前七段可见铺路没有 walkSurface，中段实际支撑回落到地面 4m，约落差 96m。逆向可走分量穷尽 1634 节点，未连接地图点；不能用飞行或现有中心线数组当通过。 | `assets/production/world-v1/interior-fixes-k/sky-wind-tea-01`：真实开口、两侧连续护栏与梁、保留原可见铺路，注册原 GLB 28 个实际顶面三角。真实 advanceWorldPlayer 昼夜往返及六工位、三条横向通行线、两侧越界护栏、NPC 完整包络均通过 CPU。 |
| `anime-street-house-3` | 26×30×52m、13 层；实际地板 25.2×29.2m；门 3.1×2.9m；梯宽 1.5m；Nobara 模型高 1.6123m、完整直径 0.752659m；灯笼约 0.70155×0.95477×0.70264m | 输出点 Y=4.0799999，灯笼按当前 3 秒上升动画顶端升至地面以上 4.113122635m；真实上方楼板底 Y=7.900000095，约第 2.5813 秒接触并最终穿入 0.293122463m。不是缩道具可解决的问题。 | `assets/production/world-v1/interior-fixes-k/anime-house3-01`：只在真实首层上楼板开 3×3m 挑空，补四边栏杆与封边。原输出位置、道具比例、NPC 和 13 层楼梯保留；材质对照与最终证据见该目录。 |

最初 13 条入口数组失败已全部核清，当前完整 server 环境下为 11 条旧数组失败。其中十间均找到有真实支撑的替代步行路线；观风茶座才是已证实无法从当前地图入口步行进入的例外。

| 房间 | 旧数组问题 | 真实入口核查 |
|---|---|---|
| `sky-observatory` | 穿过实建柱廊 | 实际 73 点 accessRoute 通过 |
| `forest-upper-herbarium` | 从高处无支撑处开始 | 地图点在真实地面；96 个实际螺旋踏步与上层平台路线通过 |
| `academy-west-reading` | 数组首点 Y=10，入口实际踏步约 Y=8.998 | 地图点稳定；实际楼梯及替代路线通过 |
| `academy-east-lecture` | 数组首点 Y=10，入口实际踏步约 Y=8.805 | 地图点稳定；实际楼梯及替代路线通过 |
| `academy-old-greenhouse` | 初版工具漏读 region fallback | 完整 server 环境下原数组已通过；真实楼面 Y=10.12 有效。北侧 19/20 源踏步被实际铺地实体埋住，但当前地图点和到工位路线可走，此处属于后续实体整理，不能报为缺地板或玩家无入口 |
| `academy-clock-reading` | 碰车站铸铁柱 | 地图点稳定，绕柱路线通过 |
| `ancient-theatre-upper` | 碰实体木柱 | 实际 102 点 accessRoute 通过 |
| `anime-hanging-guild` | 旧数组从空中开始 | 地图点稳定，实际 176 点 accessRoute 通过 |
| `service-sky-wind-tea` | 原栏杆阻挡、七段桥面无支撑注册 | 确认缺陷，K 候选修复中 |
| `service-sky-air-cargo` | 碰沿街后柜台 | 地图点稳定，实际绕行路线通过 |
| `service-ocean-coral-garden` | 碰真实花盆 | 地图点稳定，绕行路线通过 |
| `service-underground-miners-rest` | 碰灯柱基脚 | 地图点稳定，绕行路线通过 |
| `service-ancient-canal-stage` | 初版检查用 0.45m 阈值误拒绝 0.53m 落差 | 按真实 server 的 0.7m 支撑容差重测通过 |

所有 48 个当前地图到达点在昼夜真实物理积分 3 秒后均保持落地。完整房间、尺寸、道具模型、NPC 包络、楼板和原入口证据分别在 `remaining-indoor-space-audit.json`、`remaining-indoor-arrivals.json`、`remaining-indoor-contracts-report.md`、`remaining-indoor-contracts-fixture-geometry.json`、`remaining-indoor-contracts-npc-full-server.json`、`remaining-indoor-contracts-academy-entrances.json`。

初版 helper 漏了 server 对 appearance-only region 的 fallback，造成三间学院房缺地板的错误解释；该解释已撤回。旧报告以 `*-incomplete-environment-first.json` 保留并标记失效。共享 helper 已按 `world-v1-server.mjs` 的实际读取规则修正；随后 J integrator `--check` 与 118 条全环境路由均重新通过，当前报告使用完整环境。没有补隐形浮台，也没有据错误结论改资产。
