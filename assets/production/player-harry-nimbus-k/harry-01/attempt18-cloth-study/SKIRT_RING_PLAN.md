# 旧袍摆最小加环方案

这是下一次拓扑处理方案，尚未在 Blender 执行。不能据此宣称骑乘袍摆已经修好。新增环仅增加可弯曲采样；四根长袍骨的整片刚性摆转仍需另改权重或加形变校正。

## 范围与前置条件

- 对象为 `Harry_Connected_Tailored_Robe`，局部坐标与世界坐标一致，Z 向上，Y 向前。
- 先复制 mesh datablock，保留旧 mesh；不覆盖旧 blend。编辑中不要使用 merge-by-distance、重新 unwrap 或重新自动配重。
- 仅选择两端都位于 Z=0.23–0.831 m、端点高度差大于 0.060 m 的纵向边。原五段长边各加一刀，5 段变为 10 段；外层、内层以及前开襟连接面的相应纵边都选中，不能只切外表面。
- 遍历关联面检查：每个受影响面必须为 quad，且正好选择一对相对边。如果遇到三角面、相邻边同时被选中、异常开口、shape keys 或自定义拆分法线，停止并单独处理，不猜测拓扑。

## 最小 bmesh 操作

```python
bm = bmesh.new()
bm.from_mesh(obj.data)
bm.verts.ensure_lookup_table()
bm.edges.ensure_lookup_table()
bm.faces.ensure_lookup_table()

deform = bm.verts.layers.deform.active
uv_layers = [(name, bm.loops.layers.uv[name])
             for name in bm.loops.layers.uv.keys()]
if deform is None or not uv_layers:
    raise RuntimeError("需要原始蒙皮和 UV；禁止用默认数据替代")

edges = [edge for edge in bm.edges
         if all(.23 <= v.co.z <= .831 for v in edge.verts)
         and abs(edge.verts[0].co.z - edge.verts[1].co.z) > .060]

# 在此处缓存每条原边的端点坐标、两端 deform 字典，以及每个原面
# 的逐角 UV（包含所有 UV 层）、材质索引和 smooth 标记。
# 给原面写独立的整数 source-face 层，供新面回溯；不要复用用户属性。

result = bmesh.ops.subdivide_edges(
    bm, edges=edges, cuts=1,
    use_grid_fill=True, smooth=0.0,
)

# 先运行下述显式重建与验证，全部通过才 bm.to_mesh(new_mesh)。
# new_mesh = obj.data.copy(); bm.to_mesh(new_mesh); new_mesh.update()
# obj.data = new_mesh
```

这段是拓扑操作核心，不是可跳过验证直接投产的完整函数。`bmesh` 通常会插值 UV 与 deform 自定义数据，但正式处理需要确认，不能把这个行为当成验收结果。

## 显式保全 UV 与蒙皮

新顶点应仅位于原选定纵边上。利用原边端点 A、B 投影计算 `t = dot(P-A,B-A)/|B-A|²`，要求 `0<t<1` 且到边距离小于 1e-7 m；若产生不在原边上的新顶点，停止并丢弃候选 mesh。`smooth=0` 时应有“每条选中原边一个新顶点”。

新顶点各骨骼权重按 `w = (1-t)*wA + t*wB` 显式写回 deform 层，再归一化。不在这个步骤裁剪小权重或限制四影响：两个端点合并可能超过四根骨，此时保留完整结果，导出阶段再单独约束并复核。旧顶点权重必须逐项保持。

UV 必须按“面角”处理。同一顶点位于 UV 接缝两侧可能有不同 UV，禁止按顶点索引统一写一个 UV。新面通过 source-face 标记找到原面；新边顶点的 loop UV 从该原面对应边两端的 UV 用同一个 t 插值。原顶点对应 loop 直接恢复该原面的旧 UV。所有 UV 层都这样处理。任何 source-face 丢失、无法找到对应原面边的情况都停止，不用最近面猜测覆盖。

## 提交候选前的检查

- 原顶点坐标、原权重、所有原 loop UV 均不变；原材质槽及逐面材料继承保持。
- 新顶点权重有值、无 NaN、总和约等于 1；UV 数量与拓扑匹配，无意外越界。
- 整体闭合/连通状态与原物一致，无零面积面、反法线或丢失内层；原开襟形状不变。
- 分别看站立、抬腿、施法、骑乘实际渲染。随后再调袍前后骨的权重过渡、骑乘校正 shape key 或更合理的短段变形，不能把新增环当成解决硬板的全部工作。

本轮只审外观，骑乘验收保留为未完成。
