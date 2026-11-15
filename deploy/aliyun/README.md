# 阿里云独立部署准备

2026年11月15日准备稿。用户已购深圳轻量应用服务器，提供的配置为2核、2GB内存、40GB磁盘、200Mbps峰值带宽，镜像为DeepSeek Harness 0.2.1rc2。制作本说明时尚未登录核验操作系统、可用内存、现有服务或SSH方式，最终游戏域名也尚未写入。这些文件是待审核工具和模板，没有部署到服务器。

目前先准备内部验证。域名、备案和HTTPS条件未核验，课堂继续使用原公网入口。保留镜像内已有AI服务，不重置系统，不停止服务，不覆盖已有网站或全局Node环境。

## 1. 先做只读主机核验

取得用户提供的有效登录方式后，将同目录的inspect-host.sh作为普通脚本运行：

```sh
sh inspect-host.sh
```

它只采集系统、CPU、内存、磁盘、监听TCP端口、程序路径和Node版本，不读取环境变量、凭证、进程参数或服务配置，不安装软件。重点确认80、443和拟用的18796端口是否空闲，以及AI服务运行后的实际可用内存。

本机游戏使用Node 24.22.1验证；远端Node版本和实际路径仍需核对。Windows的node.exe不上传到Linux，不先替换镜像自带的Node。2GB总内存与200Mbps峰值不等于20人容量已验收。

## 2. 从明确冻结版本准备副本

工具位于tools/package-world-v1-cloud.mjs。必须传入选定版本和已核验的publication.json SHA256。默认只读取小型清单做规划，不读取全部模型，不复制或压缩约3.29GB的运行资产。

在工程根目录，用已安装的Node运行，参数中的SHA以该版本最终冻结核验记录为准：

```powershell
$cloudNode = 'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe'
& $cloudNode tools/package-world-v1-cloud.mjs --build=20261115K3 --publication-sha256=填写已核验的64位SHA
```

最终域名确认、该冻结版本通过实际试玩后，再明确生成部署副本。下例的park.example.com只是占位：

```powershell
& $cloudNode tools/package-world-v1-cloud.mjs --build=20261115K3 --publication-sha256=填写已核验的64位SHA --origin=https://park.example.com --apply
```

默认输出到.runtime/world-v1-cloud/版本号。该目录必须尚不存在；工具不覆盖既有输出，也不改冻结原件。复制时逐文件核对源与目标SHA和大小，只接受清单里的运行文件，拒绝.git、node_modules、私有运行时、环境文件、密钥和Blender等制作源。package.json与package-lock.json保留原字节。

部署副本中的邀请JSON、二维码及其已有压缩旁文件会按新域名重新生成，旧临时通道不会继续写入。其他运行文本若还包含旧通道网址，工具会明确失败，不擅自改写。新增的cloud-deployment.json记录实际副本哈希；source-publication.json保留来源清单。失败时保留未完成标记，不能拿部分目录上线。

目前没有生成真实3GB副本或压缩包。需要上传时只归档这份已验证副本，不归档整个工程、桌面技能库或.runtime目录。工具本身不执行上传、安装、SSH、DNS或服务操作。

## 3. 独立目录和正确入口

核验后再创建专用运行用户与/srv/twilight-park目录。每次发布使用独立releases子目录，current指向选定版本；不移动或重用DeepSeek的目录。安装依赖使用副本内原锁文件，命令在游戏目录运行：

```sh
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
```

冻结package.json保留了旧0.17的npm start，因此本游戏明确启动world-v1-server.mjs，不执行npm start或server.mjs。twilight-park.service.in给出独立systemd模板，Node绝对路径须替换为已检查的Linux路径；专用用户、目录及systemd本身也需先确认存在。

模板只监听127.0.0.1:18796。先确认端口无占用、游戏本机HTTP/API/WS正常，再考虑代理。模板未安装、未启用，也未设置未经测量的内存额度；需要根据AI服务实际占用和游戏实测安排资源。

## 4. 域名与HTTPS代理

确认域名归属、实际DNS解析、证书和备案等上线条件后，再填写nginx-https.conf.in的域名及证书路径。模板不申请或读取私钥，也不启用代理。先核现有80/443监听者和虚拟主机，若已有Nginx，仅加入游戏域名对应的配置；若由Caddy等网关管理，按现有网关接入，不额外启动一个抢占相同端口的代理。

不能覆盖默认网站、AI入口或已有证书配置。Nginx语法检查通过后才讨论针对现有网关的平滑加载。游戏端口仍保持本机绑定，不作为公网直接开放端口。模板保留WebSocket升级头，邀请目录使用no-store，避免后续误取旧二维码。

## 5. 实时压缩的明确边界

当前冻结K3后端关闭原生perMessageDeflate。原免费公网使用的应用层gzip来自本机K专用网关，云包没有携带这个含临时通道状态的网关。直接HTTPS代理到冻结后端可以建立WS，但不能据此声称仍有同样的实时压缩。

后续云候选的最小方案是：独立环境开关启用后端原生perMessageDeflate，level 1、双方no context takeover、concurrencyLimit 2、threshold 1024，maxPayload仍保持8192。以下只是待实施的选项，冻结K3和本轮部署模板尚未启用它：

```js
perMessageDeflate: enabled ? {
  threshold: 1024,
  serverNoContextTakeover: true,
  clientNoContextTakeover: true,
  concurrencyLimit: 2,
  zlibDeflateOptions: {level: 1},
} : false,
maxPayload: 8192,
```

旧本机网关向后端主动不协商标准压缩，因此后续开关不应改变旧线。仍需用真实直连WSS检查协商扩展、实际压缩字节、消息顺序、关闭和内存后才能确认有效，不能只检查选项存在。

## 6. 切换前的验收

- 确认原AI服务、原入口保持正常，游戏使用独立用户、目录和本机端口。
- 确认实际运行版本、冻结来源SHA、HTTP缓存和资源范围请求正确。
- 确认邀请、二维码都指向最终域名和CLASS507房间，实际HTTPS/WSS可用。
- 先做两个浏览器互见、移动、跳跃、飞行和离开设施，再由大陆、香港同学分别复测。
- 观察游戏与AI同时运行时的内存、CPU、服务器时间和断线情况，再逐步增加人数。

登录授权、最终域名、真实主机信息和以上验收未完成前，不能标记“部署完成”“长期稳定在线”或“20人通过”。
