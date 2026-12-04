# R1网站接续

2026年12月3日，制作人已把两文件上传至Workbench。监督聊天已经通知接管本次网站核验与发布，本聊天只整理本地交接。先确认唯一发布操作者，再决定由谁接续，避免并行更新或回滚。

## 已知状态

目标20261203-507-004-R1，production=e68bc6628f37c1b423b04b5e5f464f23d8612149。此前004=5df0b30ff0cdcc9ac89e21ae548e78d47e6a9247。旧线上16B回退点74bd320b13b35a34a5d5da9d4f2d74653d5160a7。固定S2目录 /srv/twilight-park/releases/20261119S2-domain-20261124。

交接前公开接口最后读到20261130-MAIN-16B-PLAY。新版526文件约809,890,921字节，80动态资源、本机双浏览器/换装刷新/五项完整乘坐通过。对应 output/507-004/release-20261203-507-004-R1/verification.json、final-pack-two、final-pack-rides。

云端旧控制器普通Git fetch有120秒上限，26.6MB新Git对象在慢链路只到3–4MB就被终止。已启动单次加时任务 twilight-park-r1-e68bc66.service，01:08:32记录MainPID502740、active/running，01:13左右192秒收到7,020,543字节。一次进程Git2400秒/LFS1800秒，原锁、候选验收、切换回退保留。PID/进度是历史快照，需现场复核。

本聊天未执行上传包prewarm，也未观察到R1激活。监督聊天可能之后继续处理。生产GitHEAD已固定，不再另推。

## 上传文件

本机 C:\Users\ROG\Desktop\507网站同步。用户已确认上传，预期/home/admin，最终路径需ls确认。

| 文件 | 字节 | SHA256 |
| --- | ---: | --- |
| 507-004-R1-from-16B-offline.zip | 216261708 | 19231d60148871f1d3d6e2b5899baffb60854126b92579c21ffebdde7ff2eb68 |
| prewarm-r1.py | 7133 | 99d58651129bab7a5c7772ded4a59b03b991da908061083f444e445ecf6daf3a |

release.json SHA256=f6f97244dda5a5cc69ee073a4b84efe5fc12cfcfc34e3c2360f402b5d8f33275。ZIP含原生Git bundle与158个增量对象，结合16B及固定S2本机恢复526/526项并逐项哈希通过。包内cloud-recovery有ZIP、脚本及模拟证据。

预热脚本只校验、写Git/LFS缓存和独立恢复引用。使用原控制器同一把锁，忙时退出。重复运行复用缓存，不切current/previous/FETCH_HEAD或部署状态。

## 状态检查

已登录入口为深圳轻量实例6437707504c04113aa0e107bb4b66188，宝塔Linux面板-sxxm，远程连接→Workbench，或命令助手。交接包不含凭据。下面仅查状态。

~~~sh
sudo -n systemctl show twilight-park-r1-e68bc66.service -p ActiveState -p SubState -p MainPID -p ExecMainStatus
sudo -n journalctl -u twilight-park-r1-e68bc66.service -n 55 --no-pager
sudo -n journalctl -u twilight-park-production.service -n 55 --no-pager
sudo -n cat /srv/twilight-park/ops/production/state.json
sudo -n readlink /srv/twilight-park/current
ls -lh /home/admin/507-004-R1-from-16B-offline.zip /home/admin/prewarm-r1.py
~~~

production.py status会取锁并recover，单纯读state.json更适合只读检查。

若已激活R1，直接公网验收；若加时下载在增长且能完成，可等原任务。若决定用上传包，由唯一发布操作者让更新锁空闲，保留实际游戏服务。不能删锁或绕过锁。

## 需要改用上传包时

先cd /home/admin并sha256sum两个上传文件，对照上表。协调确认采用恢复路线且无其它发布者，再停止更新任务，保留twilight-park.service及网页网关继续服务。

~~~sh
sudo -n systemctl stop twilight-park-production.timer twilight-park-production.service twilight-park-r1-e68bc66.service
sudo -n python3 /home/admin/prewarm-r1.py /home/admin/507-004-R1-from-16B-offline.zip
~~~

成功结果含build、cached=158及written/reused。随后用原控制器执行目标commit update，仍须核对远端HEAD和原候选/HTTPS验收。可用一次性systemd作业避免浏览器断开终止；下面是直接终端入口。

~~~sh
sudo -n python3 - <<'PY'
import importlib.util, sys
path = '/srv/twilight-park/ops/production/production.py'
spec = importlib.util.spec_from_file_location('production_r1', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.GIT_NETWORK_TIMEOUT = 2400
module.LFS_FETCH_BUDGET = 1800
sys.argv = [path, 'update', 'e68bc6628f37c1b423b04b5e5f464f23d8612149']
module.main()
PY
sudo -n systemctl start twilight-park-production.timer
~~~

失败也要恢复更新定时器，保存报错并读switch/state/current确认处境。旧release保留。依赖差异可能触发npm ci，需要看实际journal。

## 公网验收

两个域名/api/world返回R1，HTTP/WSS同实例。从 https://www.denghaonan.cn/ 冷启动实走原站跳转，历史根重定向带旧缓存参数，必须测客户端版本重载。

实测两独立浏览器同房、移动、换角色和刷新，五项购票运行下车。异地参与者或不同真实网络设备另验，local-cross-rehearsal只有本机演练。

已有脚本 output/507-004/two-visitors.cjs、ride-flow.cjs、public-root.cjs，先检查expectedBuild与输出目录。保存版本、生效时间、资源状态、截图、首次加载和回退点后，再给制作人可用地址。

待验地址 https://www.denghaonan.cn/public/world-v1.html?room=CLASS507&v=20261203-507-004-R1 。BOSS、围墙与后续美术继续新的本地版本，R1不能同build改文件；新发布需要制作人指令。
