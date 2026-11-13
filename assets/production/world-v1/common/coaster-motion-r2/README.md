# 过山车动作 R2

这是独立的过山车动作派生源。原四设施源 `../rides-editable.blend` 保持原字节，其他三项设施的运行模型与姿态定义保持原样。

这里修复两个独立问题：源四元数分量插值的符号断点，以及姿态表遗漏速度曲线折点。后者即使在表格端点完全对齐，端点之间仍曾偏离车体约1.52米，必须用实际GLB作稠密验证。

四辆车原来各有六处相邻四元数符号不连续。修复将同一旋转的四个分量一起取反，使连续关键帧位于同一半球，保留原位置曲线、关键时刻、线性插值、轨道、几何、UV、材质和90秒双圈设计。未来生成入口 `tools/world-v1-build-common.py` 已采用相同规则。

`editable.blend` 保留可编辑车辆、轨道、座位和眼位。`rotation-export.glb` 是从这个源文件实际导出的纯变换动画。发布工具只把四条旋转输出复制到现有运行 GLB；原 JSON、几何、材质、图像、位置及时间访问器字节均保留。原运行模型和旧姿态表保存在 `history/`。

姿态表保留0.125秒基础网格，并加入所有原始运动关键时刻，每座由721条扩充为1081条。运行端按真实时间二分查找并插值，避免跨越速度曲线折点时切弦。其他设施继续使用原等间隔表。

CPU验证覆盖实际运行GLB的座位和眼位。每1/120秒检查完整90秒的八个座位，共86,408组：最大脚位误差5.40毫米，最大眼位误差7.52毫米。记录见 `output/world-v1-coaster-motion-r2-verification.json` 和 `output/world-v1-coaster-interstitial-verification.json`。此处记录源、导出和数学验证；实际完整乘坐与第一人称镜头另行验证。

重建依次使用 `tools/world-v1-repair-coaster-motion.py` 和 `tools/world-v1-publish-coaster-motion.mjs`。前者通过 Blender 后台CPU打开原四设施源并生成派生源，不进行渲染；后者验证非旋转字节与实际GLB姿态后发布。冻结源的只读姿态重采入口是 `tools/world-v1-resample-coaster-motion.py`，独立运行模型校验入口是 `tools/verify-world-v1-rides.mjs`。

正常全量构建 `tools/world-v1-build-common.py` 会先保证过山车四元数同半球，再调用公共 `world_v1_common_support.ride_contract` 提取姿态。该公共入口仅对过山车合并原位置和旋转关键时刻；其他三设施保持原等间隔采样。R2修复与只读重采也调用同一入口。缺少原运动关键时刻时提取会报错，校验器也会拒绝退回仅721条的过山车表；发布器保留非均匀采样元数据，并在写入前以实际GLB每1/120秒核对脚位和眼位。
