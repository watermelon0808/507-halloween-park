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

## 7. 2026年11月15日实际准备进展

以上各节保留最初准备时的状态。本次已通过轻量服务器命令助手核验：Alibaba Cloud Linux 4.0.6、Node v24.22.1，可用内存约1329MiB，磁盘剩余33G。现有Caddy服务监听80端口，AI后端监听127.0.0.1:3080。后续只读核验确认Caddy配置路径为/etc/caddy/Caddyfile，/srv/twilight-park尚不存在，127.0.0.1:18796尚未监听；完整配置没有输出或人工展开，仅检查监听字段，没有修改配置。实际云端执行及来源记录由主代理保存。

本地内部测试包选用已冻结的20261115K2，来源publication SHA256为5a38258c4dce2ce15a43fb3a6169387e1f43fd3a61258acd0ae6e4016449cdac。K3仍在验收，本包不包含K3候选代码或新美术。已逐文件核对777个运行载荷，生成独立副本.runtime/world-v1-cloud/20261115K2；仅邀请JSON、二维码及已有压缩旁文件改为https://denghaonan.cn。来源冻结文件没有修改。该域名在包中只是预定目标，裸域DNS、TLS和备案尚未验收。

分发归档在.runtime/world-v1-cloud/archives/20261115K2-domain-01/。world-v1-20261115K2.tar.gz共2392753007字节，SHA256为1206d6200cf0ec53805b5c030c48b3aa800bc3e52cd9525880a5d88590003955。实际流式读取归档后，779个正规文件全部通过名称、大小和SHA核对，包括777个运行载荷和两份清单；没有链接或特殊文件。归档不包含node_modules、凭据、私有运行时或Blender制作源。为适配Workbench单文件上传限制，另生成有序part01至part03三份，每份不超过768MiB，精确大小和SHA见同目录archive-manifest.json、SHA256SUMS以及output/aliyun-K2-local-package-verification.json。归档和分片均保留。

inspect-caddy-isolation.sh是本次追加的只读核验脚本。install-internal-k2.sh是供审核后的内部安装脚本，尚未在云端运行：要求已核验的三片位于/home/admin，拒绝已有游戏目录、服务用户、服务单元或18796监听；先验证分片、归档及全部载荷，再在/srv/twilight-park下创建唯一release和无登录服务用户。它使用原锁文件安装依赖，禁用npm安装脚本，以原systemd模板启动127.0.0.1:18796。解包保留mtime，本地181个压缩旁文件均未过期。脚本保留上传片、合并归档和失败现场，不重置系统，不设置开机启用，不改Caddy、AI、DNS或防火墙。执行超时应至少600秒。任何失败先核对具体阶段，不直接重复执行。

本次重新执行打包工具的8项测试均通过；安装脚本仅完成Bash语法、内嵌Python语法和与原服务模板一致性检查。上传、Linux安装、HTTP/API/WS、真实浏览器、多人互见及大陆香港复测均需要后续实际证据。这份准备记录不表示服务器部署或正式发布已经完成。

随后独立审阅收紧了安装脚本：固定程序路径，隔离Python的当前目录导入，通过文件描述符和复制时哈希读取上传片，暂存归档限root读取；就绪等待60秒，失败只停止本次新建游戏服务。17项本地检查覆盖语法、流式哈希、独占创建及失败分支；Windows不能代替Linux的O_NOFOLLOW和UID1000权限实测。原审阅报告保留，当前脚本哈希及范围见output/aliyun-K2-install-hardening-verification.json。

verify-internal-k2.mjs供实际启动后单独运行，检查HTTP压缩、模块路由、模型范围读取、私有路径拒绝，以及同一临时房间的两条真实WS连接。它也核对原Caddy和AI监听仍在，但不读取AI网页内容，不能据此证明AI业务或20人负载正常。该脚本的4项本地自检只覆盖解压帮助函数，尚未在云端运行。

verify-internal-k2.mjs供安装后的云端内部检查使用，不启动或修改服务。它核对HTTP压缩响应、K2元数据、邀请、模型范围请求、私有路径隔离及两个真实WS客户端互见，并在前后检查现有Caddy和AI监听。冻结K2后端本身不协商permessage-deflate，邀请缓存头是no-cache；旧PC网关的实时压缩及no-store规则不会自动随包转移。脚本本地仅完成语法和4项解压函数自检，没有在本机运行网络或服务检查。新二维码已通过仅本机元数据服务检查，未发现AI专属元数据；该服务的c2patool不可用，完整C2PA工具核验未完成，图片像素及来源信息均未改动。

## 8. 三片已在服务器接收并通过哈希核验

2026年11月15日20:47:28（北京时间），命令助手实际执行twilight-upload-inspect-20261115-02，执行ID为t-sz0736sbbjxw6io，退出码0。服务器UTC时间为2026-11-15T12:47:28.698848+00:00。三片均为UID1000持有的正规文件，大小分别为805306368、805306368、782140271字节，SHA256全部匹配本地归档清单；allThreeArrived和allUploadHashesMatch均为true。第三片曾遇到Workbench连接超时，同一任务重试后完成，没有重新上传前两片或删除上传文件。证据见[云端接收核验](../../output/aliyun-K2-upload-arrival-02-verification.json)。

同次只读检查确认Node实际路径为/usr/local/bin/node，npm实际路径为/usr/local/lib/node_modules/npm/bin/npm-cli.js，Node不位于/home下。以上只证明分片接收完整及这两条程序路径，不代表合并归档、云端安装或游戏服务验收已经完成。

本阶段尚未运行install-internal-k2.sh，等待安装动作确认；没有新建游戏服务或修改Caddy、AI、DNS、防火墙。ICP备案状态仍未确认，域名尚未作为游戏公网入口启用。后续先安装仅监听127.0.0.1:18796的独立服务，再执行HTTP/API及双WS内部检查；备案、HTTPS/WSS、浏览器与大陆和香港设备复测分别验收。现有公网K2继续保留，K3与新美术不随本包发布。

## 9. 正式服自动发布

正式服从私有仓库的 `production` 分支读取已冻结的游戏包清单。向 `main` 推送开发代码和美术稿可以继续照常备份。`production` 保留 S2 基线，清单包含 850 个文件。阿里云定时器在上一轮结束后间隔一分钟检查分支。更新后的控制器逐文件验证哈希，优先复用本机文件与普通 Git 快传对象，其余文件从 Git LFS 获取。每个通过校验的候选版本放在独立目录。

上线前在服务器内部测试入口、静态资源、模型下载和七人房间。检查通过后，切换 `current` 并重启游戏进程，再验证正式 HTTPS 和 WSS。公网验证失败会尝试恢复旧版本并复验。换版或回滚会让正在游玩的连接短暂中断。旧版文件保留在服务器上。

生成并验证新的冻结版后，用实际版本号和发布清单 SHA 执行以下命令。

```powershell
node tools/package-world-v1-cloud.mjs --build=<BUILD> --publication-sha256=<SHA256> --origin=https://denghaonan.cn --apply
node deploy/aliyun/prepare-domain-package.mjs .runtime/world-v1-cloud/<BUILD>
node deploy/aliyun/stage-production.mjs .runtime/world-v1-cloud/<BUILD> --push
```

### 私有生产分支快传

正常发布默认附带普通 Git gzip 对象。压缩对象与 LFS 指针都留在现有私有 `production` 分支，共用已配置的 GitHub SSH 访问。对象以内容 SHA256 命名，同一文件随多个版本发布时可复用 Git 对象。旧命令中的 `--fast-transport` 仍可使用。

```powershell
node deploy/aliyun/stage-production.mjs .runtime/world-v1-cloud/<BUILD> --verify-only --fast-transport
```

上面的只读预检核对冻结包并报告压缩字节数。省略 `--fast-transport` 时，仅校验冻结包。回滚沿用旧版本清单。快传最多带 64 个对象，单个原始对象最多 64 MiB，总原始体积最多 128 MiB，压缩体积最多 32 MiB。超出预算的载荷仍通过 LFS 获取。

云端需要通过现有授权通道更新一次 `/srv/twilight-park/ops/production/production.py`，替换安排在发布任务空闲时。更新后，控制器先校验 LFS 指针，再读取已认证提交中的 gzip 对象。解压长度和 SHA256 一致才写入原 LFS 缓存。缺失或损坏的快传对象走原 LFS 路径，候选验收和回滚继续使用现有流程。旧控制器可继续从同一个提交通过 LFS 部署。

常规 Git 网络操作每次限时两分钟，单次检查中的 Git LFS 下载合计限时七分钟。超时会结束本次传输，保留现网版本和已经校验的缓存，定时器下轮重新读取最新提交。候选准备好后会再核对生产分支，分支已更新时保留候选文件并等待下一轮。

要通过 GitHub 恢复指定版本，将旧 `production` 提交的清单重新发布。历史提交会保留。

```powershell
node deploy/aliyun/stage-production.mjs --rollback <PRODUCTION_COMMIT> --push
```

定时器启用后，也可在阿里云命令助手用 root 查看状态或直接回滚到上一版。末尾加上保留目录名可指定版本。

```sh
python3 /srv/twilight-park/ops/production/production.py status
python3 /srv/twilight-park/ops/production/production.py rollback
journalctl -u twilight-park-production.service -n 60 --no-pager
```

首装需要在阿里云执行 `bootstrap-production.sh`，把它生成的公钥登记为 GitHub 仓库的只读 Deploy Key，再把 `production.py`、`verify-release.mjs` 和激活脚本安全传到服务器。执行 `activate-production.sh` 会先确认当前 S2 和 GitHub 上的 S2 哈希匹配，再启用定时器。

服务器缺少 Git LFS 且初次下载超时时，在命令助手用 root 执行 `finish-production.sh` 的内容，超时设为 1200 秒。下载会保留已收到的字节，完整包通过官方 SHA-256 校验后才安装并进入 S2 验收。日志最后应显示定时器 `enabled` 和 `active`。

2026 年 11 月 24 日，阿里云已自动发布版本标识测试稿 `a84223e`，再通过恢复提交 `7dfedc4` 回到 S2。两版均通过公网页面、资源、模型范围读取和七人同房验收。回滚提交新增上传对象为零，换版时观测到短暂的 HTTP 502，进程恢复后复验通过。因公网验收失败而触发的自动恢复在隔离测试中验证，云端本次执行的是主动回滚。
