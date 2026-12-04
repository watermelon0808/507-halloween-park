# lead 交付区（可被构建流程直接消费）

美术总监交付的贴图与模型，放在项目资产树内，方便接入。**不含任何代码改动。**

## 目录

```
assets/world-v1/lead-delivery/
├─ textures/   18 张 1024² 可平铺 PBR
├─ boss/       hero-court-12m.glb + VALIDATION.json
└─ previews/   5 张实测图（paving / pbr / segment1），仅供对照，不要当贴图用
```

## 贴图清单

| 用途 | 文件 | 平铺 |
| --- | --- | --- |
| 城堡石材 | `castle_stone_albedo/_roughness/_normal/_ao` | 2 m |
| 地面斜铺（1024，替代 paths-tex 96²） | `paths_diamond_albedo/_roughness/_normal` | 4 m |
| 花岗岩板材（干） | `granite_paving_albedo/_roughness/_normal/_ao` | 4 m |
| 花岗岩（湿） | `granite_paving_wet_albedo/_roughness` | 4 m |
| 铜绿屋顶 | `copper_roof_albedo/_roughness/_normal` | 3 m |
| 墙脚湿渍 | `wall_base_grime` | 贴花带 |
| 檐下积灰 | `eaves_grime` | 贴花带 |

## 接入要点

1. albedo 用 sRGB；roughness / normal / ao 用 Linear（Non-Color）
2. 法线强度：石材 1.2、铺装 1.0、铜 1.0
3. 干湿铺装共用一张法线，湿版只换 albedo + roughness
4. 斜铺若用 4 m 平铺，单颗菱形 1 m；要 0.5 m 就改 2 m
5. 脏迹是 RGBA 贴花，alpha 即强度；浓的一侧贴地/贴檐（两张方向相反）

## 12m BOSS

- `boss/hero-court-12m.glb`：源自 `boss-6m.glb`，只把 `Hero_Rig` 节点缩放 3.4893 → 6.9786
- 网格顶点未烘焙（仍 0..6），蒙皮 inverseBind 会抵消原缩放，所以世界高度 = 12.00 m
- 校验见 `boss/VALIDATION.json`
- **接入时不要再做运行时归一**，否则会变成 24 m

## 使用约束

- 这是可平铺的程序生成贴图，无第三方版权
- 允许改色、加脏、重命名；改动后请在自己的 manifest 里记录
- 本目录只增不改，不会被构建删除


## 追加（12:05）：金属与织物三套

| 素材 | 文件 | 建议用途 |
| --- | --- | --- |
| 铁锈 | metal_patina_albedo/_roughness/_normal | E2_iron、H2 铁件，平铺 1.2m |
| 铜绿 | bronze_patina_albedo/_roughness/_normal | E2_bronze 系列、招牌铜，平铺 1.5m |
| 织物 | fabric_weave_albedo/_roughness/_normal | DAY_*_silk、E2_ivory、柳编，平铺 0.6m |

- 三套均为 512²、可平铺、无第三方版权
- 织物贴图是中性灰（值域 200–210），靠材质 color 染色，不要覆盖成白
- 金属法线强度建议 1.2–1.5；织物 0.8–1.0

## 追加（12:15）：石灰抹面与木纹

| 素材 | 文件 | 建议用途 | 平铺 |
| --- | --- | --- | --- |
| 石灰抹面 | plaster_stucco_albedo/_roughness/_normal | E2_ivory 等浅色墙面 | 2.5m |
| 木纹 | wood_grain_albedo/_roughness/_normal | E2_wood / H2_BOOKS 木作、招牌 | 1.0m |

- 抹面近似中性灰白（214 左右），可用材质 color 调暖/调冷
- 木纹含 4 个结疤与波动纹理，方向沿 U；横梁请旋转 UV 90°
- 至此 lead-delivery/textures 共 27 张：石材、铺装、铜绿、脏迹、斜铺、铁锈、铜绿、织物、抹面、木纹

## 追加（12:35）：材质挂载表 material-overrides.json

按材质名把贴图挂上的现成配置，共 **179 个材质**：

| 贴图组 | 材质数 |
| --- | --- |
| bronze_patina | 63 |
| wood_grain | 47 |
| plaster_stucco | 40 |
| metal_patina | 15 |
| fabric_weave | 14 |

用法：读 `materials[]`，按 `material` 名字匹配场景材质，给 `map/roughnessMap/normalMap`
赋对应贴图（路径见 `sets`），`repeat` 照表设置；`normalScale` 按 `sets` 里的值。

- 表里的 `color` 是原材质颜色，可保留用于染色（织物尤其需要）
- 铁/铜的 `metalness/roughness` 也已给出，可一并覆盖
