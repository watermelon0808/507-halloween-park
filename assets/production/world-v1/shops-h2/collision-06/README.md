这是 J 的独立碰撞 metadata 校正，未改 live world、旧 05/06 Blender 源、GLB、玩法、灯位、材质或测试。正式候选为 `migration-patch.json`，与 `output/J06-five-shop-collision-correction-patch.json` 完全相同；SHA256 为 `85bf71ff8502d37bcef87d0ef5b37fac6a55f2fa44ea3158e2611be3c91e5870`。

根因是五店定制窗导出时，把墙局部 corners 直接交给需要 native-world 点的 record_solid。实际 J 夜间环境中，灯笼店第 423 号玻璃代理因此落在主街 X[1.5,6.1]、Z[6.1725,6.2275]。巡游单项在旧测试环境和真实 manifest 夜层中均出现同样七次碰撞，不能通过放宽测试解决。

校正只涉及四个完整数组路径：`shop-apothecary-h2/colliders`、`shop-lanterns-h2/colliders`、`shop-curios-h2/colliders`、`shop-tailor-h2/colliders`。八条完整 before 记录替换为十二条实际玻璃面代理；魔药铺和裁缝馆凸窗各保留三个独立斜面，净增四条记录。主记录 ID 保留，其余记录和全部其他 world 字段保持一致。代理取实际 Blender mesh 的 world 顶点，沿真实面法线赋予 0.055m 碰撞厚度，不继续沿用窗内侧的旧手算平面。

`blend-proxy-evidence.json` 包含六店源文件 SHA、所有 parents/local/world 变换、目标玻璃的实际顶点和十二个代理。`glb-window-evidence.json` 逐个对应原 GLB 的实际顶点，最大位置残差为零。六店共 974 条既有代理中，只有这八条落在所属建筑外包络之外；另有 468 个可直接匹配的墙、屋顶、玻璃、楼板代理与源网格世界 bounds 完全一致。原源及运行包没有重导或覆写。

最终验证使用 `verification-report-walk-body-v2.json`，不要使用首版 `verification-report.json` 作窗面验收。首版的低层窗 probe 使用 fly mode，其中 60 次先命中 GROUND；该错误报告保留。V2 改用正常 walk mode，72 个正面、背面、近边角接近全部被挡，隔离测试明确要求命中指定 pane ID。`negative-collision-controls.json` 用相同实际位置重放：正确代理挡住 72 次，漏变换、重复变换、删除代理分别挡住 0 次，均违反所需窗面碰撞契约。

候选重放后，两种环境的巡游 4464 个采样均为零碰撞。`five-shop-118-routes.json` 的五店门口、楼梯、工位、搬运和完整 NPC 包络 118 项通过。`remaining-48-room-audit.json` 的房内首踏步、全部跨层楼梯、工位及 NPC 路线无失败；22 条历史入口数组失败与此前完整环境审计相同，属于已记录的 11 间房昼夜旧数组，其中观风茶座仍待 K 修复接入。本报告没有把这些旧数组写成全部通过。

`original-parade-red.log` 保留原始失败。`authoring-exporter-corrected.py` 和 `blender-source-probe.py` 是本次代码的归档副本；从项目根目录复查应运行 `dev/audit-j06-five-shop-blend-proxies.py`、`dev/probe-j06-parade-glass-correction.mjs` 及相应只读验证脚本。根进程仍需检查完整 before 记录后自行应用，随后独立更新 provenance/catalog 并重跑全套测试。
