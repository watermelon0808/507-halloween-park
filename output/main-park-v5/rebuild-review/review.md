# 暮光乐园 v5 浏览器实拍

在 8898 独立地图中，以 1920 × 1080 拍摄 27 张实际画面。S01–S13 各使用同一机位、朝向和投影拍摄白昼和夜晚。S14 在烟花轮放期间拍摄夜秀。对照图左侧为浏览器实拍，右侧为对应定稿。

| 机位 | 对照 |
| --- | --- |
| S01 入口 | [双塔、透空月蚀孔、花坛与两辆餐车](entrance-comparison.png) |
| S02 花坛 | [三级花池与南瓜小人](parterre-comparison.png) |
| S03 主街 | [店招、实体橱窗、灯串与低雾](street-comparison.png) |
| S04 湖前广场 | [圆形铺装、BOSS 独立照明、六个桌位与摩天轮发光轮带](plaza-comparison.png) |
| S05 BOSS 近景 | [台座与桌位](tables-comparison.png) |
| S06 西岸栈道 | [近处橙灯栏杆、对岸灯带与湖面倒影](lake-comparison.png) |
| S07 飞行环 | [实体环口与双柱](hoop-comparison.png) |
| S08 西游乐区 | [设施与登乘前场](rides-comparison.png) |
| S09 高地设施区 | [同机位真实遮挡](highland-comparison.png) |
| S10 过山车 | [V04 首坡与翻转段](coaster-comparison.png) |
| S11 换装室外侧 | [正式「月影换装室」门牌与入口](wardrobe-comparison.png) |
| S12 换装室内部 | [三面镜、两边衣架和圆形试装台](fitting-comparison.png) |
| S13 全园 | [正交地图和主次动线](aerial-comparison.png) |
| S14 湖面夜秀 | [月幕水秀、烟花、舞台光与摩天轮倒影](fireworks-comparison.png) |

S09 的定稿展示了八台高地设施。当前实机只完成这八处的场地和候乘区，八台设备本体仍待建模。从这个固定机位能看到前景的店屋、树木和飞行环，部分场地会被遮住。

S01 白昼能从门楣圆孔看见天空。夜里的南瓜刻面有独立局部暖光，背侧皮肤保持原样。[南瓜小人正、侧、背实拍](pumpkin-imp-lighting-review.png)

同机位调光前后，取画面中的门楼侧墙和主街首店左墙做像素抽样。接近白色的像素比例分别从 35.96% 降到 0.14%、从 17.06% 降到 0.04%。这是浏览器截图的亮度统计。[前后对照](lighting-before-after.png)

浏览器加载 18 个模型，54 条资源请求无失败，页面日志无错误或警告。27 张画面逐一核验时段可见性，全部没有可见的错季节点。相机与时段通过自动核验。帧间隔数据来自封版前这台 RTX 5080 机器上的 Edge 固定夜景测试，覆盖六个机位，每个机位约 4.1 秒。整体验收范围是地图、镜头和画面，联机、游乐玩法和跨设备帧率需要各自验证。

[镜头与时段核验](camera-phase-checks.json) · [浏览器加载明细](browser-checks.json) · [帧间隔分位数](frame-cadence-checks.json)

