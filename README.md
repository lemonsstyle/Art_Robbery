# 神偷大盗 · Art Robbery Online

Reiner Knizia《神偷大盗 / Art Robbery》的在线朋友局实现。服务端权威判规则，浏览器端只发操作意图；支持 2–5 人房间、断线重连、掉线托管和再来一局。

所有牌面、圆片、图标都由代码生成，没有位图素材：卡牌用 CSS + SVG 排版，圆片用 CSS 圆形与几何图标组合；动作音效由 Web Audio 实时合成，快捷语语音是离线 TTS 文件，大厅背景音乐是本地 mp3。

## 技术与结构

- `client` — React 19 + Vite 7：界面、牌桌、动效与 WebSocket 客户端。
- `server` — Node.js + `ws`：房间、座位、重连、服务端权威状态机和静态资源托管。
- `shared` — 纯 TypeScript：规则引擎、牌库/圆片数据、事件文案、前后端共享类型。
- `神偷大盗-规则整理.md` — 原始规则整理与待核实清单。
- `apple-design.md` — 界面与交互的判断标准。

### 代码地图

```text
shared/src
  types.ts        牌/圆片/玩家/待决策/视图/结果；人数与轮次常量
  data.ts         55 张牌、每轮 9 枚圆片、白点分布、洗牌与 RNG
  engine.ts       Game 状态机：出牌、抢牌、看门狗、老板结算、轮末/终局计分
  chat.ts         6 条快捷语白名单
  index.ts        共享包出口

server/src
  rooms.ts        房间/座位/房主/重连令牌/过期回收
  limits.ts       连接数、消息频率、加入失败和建房限额
  index.ts        HTTP + WebSocket 协议、计时器、断线托管、静态托管

client/src
  App.tsx              页面级切换：Landing → Lobby → GameTable
  hooks/useSocket.ts   连接、自动重连、rejoin、动作 API
  components/
    Landing.tsx        建房/加入/规则入口
    Lobby.tsx          座位、邀请码、开始
    GameTable.tsx      牌桌布局、手牌、快捷语、回合状态
    PlayerSeat.tsx     对手席位、持有物与赃物
    PlayingCard.tsx    代码绘制的牌面
    LootTile.tsx       代码绘制的圆片
    ActionLayer.tsx    飞牌/抢片/小狗/老板失效等动作层
    PendingPanel.tsx   选圆片、选抢谁、看门狗二选一
    GameOver.tsx       终局排名与四轮分段
    ActionLogModal.tsx  最近动作弹窗
    RulesModal.tsx      规则与示例牌
    VaultStacks.tsx     已封存轮次的筹码堆
    Icons.tsx / DogRunner.tsx
  lib/sound.ts         Web Audio 合成音效
  lib/chatAudio.ts     快捷语语音播放
  lib/clipboard.ts     复制降级方案
  styles.css           设计 token、响应式布局、全部动效关键帧

client/public/audio/chat-1.mp3 … chat-7.mp3
client/public/audio/lobby-covert-affair.mp3
deploy/art-robbery.service
deploy/nginx-art-robbery.conf
```

### 常用命令

```bash
npm run dev        # 构建 shared 后并行启动 server(8787) + client(5173)
npm run build      # shared → server → client
npm start          # 生产模式，需先 build
npm test           # 构建 shared + shared/server 测试
npm run typecheck  # 三个 workspace 的类型检查
```

> 服务端测试直接 import `@steal/shared` 的 `dist`。只跑 `npm run test -w @steal/server` 之前要先执行 `npm run build -w @steal/shared`，否则可能读到旧构建。

## 一局游戏怎么流转

1. 浏览器只发“意图”（`play`、`chooseTile`、`chooseSteal` 等）。`server/src/index.ts` 校验会话后调用 `Game` 的对应方法。
2. `shared/src/engine.ts` 是唯一规则来源：修改状态、写入 `events`，再由 `buildView` 生成每个玩家各自的视图（自己的手牌在 `you.hand`，其他玩家只有 `handCount`）。
3. 客户端不自己判规则，只渲染 `view`；`view.seq` 变化时，用本批 `events` 触发飞牌、圆片移动、小狗和音效。
4. 阶段：`LOBBY` → `PLAYING` →（中央圆片拿完）`RAID_END` → 下一轮 `PLAYING` → … → `GAME_END`。
5. 一个回合：出牌 → 必要时进入 `pending`（选圆片 / 选抢谁 / 贪心贼 / 看门狗）→ 结算并补牌 → 下一位。中央 9 枚圆片拿完即结束本轮。
6. 轮末：检查老板是否保住 → 本轮圆片标记 `secured` → 手牌保留、牌堆不洗；持狗者下一轮先手。

### WebSocket 协议

- 客户端 → 服务端：`create`、`join`、`rejoin`、`start`、`play`、`chooseTile`、`chooseSteal`、`chooseGreedy`、`dogResponse`、`quickChat`、`rematch`、`leave`、`ping`。
- 服务端 → 客户端：`session`（房间码、玩家 ID、重连令牌）、`state`（完整 `GameView`）、`error`、`left`、`superseded`、`pong`。
- 任何合法操作都会广播新的 `state`；客户端不要本地推进回合，也不要自己计算得分。

### 想改东西先看哪里

| 想改什么 | 先看 |
| --- | --- |
| 牌库、圆片数值、白点 | `shared/src/data.ts` |
| 出牌、抢牌、老板、看门狗、计分 | `shared/src/engine.ts` |
| 人数、轮数、共享类型 | `shared/src/types.ts` |
| 房间、重连、超时、过期回收 | `server/src/rooms.ts`、`server/src/index.ts` |
| 牌面 / 圆片 / 图标 | `PlayingCard.tsx`、`LootTile.tsx`、`Icons.tsx` |
| 飞牌、抢片、小狗动效 | `ActionLayer.tsx`、`DogRunner.tsx`、`styles.css` |
| 手机 / 桌面布局 | `styles.css` 里的 `min-width: 901px`、`max-width: 900px`、`620px` 媒体查询 |
| 音效与静音 | `client/src/lib/sound.ts` |
| 快捷语 / 语音 | `shared/src/chat.ts`、`client/src/lib/chatAudio.ts` |

> `styles.css` 里同一选择器可能在多个媒体查询中出现，文件越靠后越优先。排查布局问题时，以最后生效的规则为准，不要只看前面的定义。

## 复制邀请链接 / 房间码

- HTTPS 或 localhost 下优先使用 Clipboard API。
- 通过局域网 HTTP 访问时，Clipboard API 不可用，会自动降级到隐藏 textarea + `execCommand("copy")`。
- 如果浏览器仍拦截复制，页面不会再弹出阻塞式 prompt，而是显示一个自动选中的只读输入框，让玩家手动复制链接或房间码。
- “复制邀请链接”和“只复制房间码”各自有独立的成功/失败反馈。

## 本地开发

```bash
npm install --legacy-peer-deps
npm run dev
```

- 前端: `http://localhost:5173`
- 服务端: `http://localhost:8787`，WebSocket `ws://localhost:8787/ws`
- 开发时前端自动连接同主机名的 `8787` 端口。

如果 npm 的 peer 解析正常，直接 `npm install` 也可以；当前服务器上使用 `--legacy-peer-deps` 规避了 npm 10 的 `edgesOut` 解析错误。

## 构建与部署

```bash
npm run build
PORT=8788 HOST=127.0.0.1 npm start
```

生产环境用 Nginx 反代：Nginx 监听公网 `8787`，Node 只监听 `127.0.0.1:8788`。朋友的访问地址仍然是 `http://<服务器IP>:8787`，不需要任何客户端配置。

- 页面: `http://<服务器IP>:8787`
- 健康检查（仅本机）: `http://127.0.0.1:8787/health`
- 邀请链接: `http://<服务器IP>:8787/?room=房间码`

房间码为 6 位字母。公开部署时的默认上限：

- 全服最多 50 个房间；同一 IP 最多创建 3 个房间。
- 未开始的房间 5 分钟无加入/重连活动会自动关闭；牌局结束 5 分钟无操作也会关闭。
- 所有玩家都掉线时，只有牌局连续 10 分钟没有任何进展（包括托管自动出牌、进入下一轮等状态变化）才会清理；只要托管还在推进，房间就保留。
- 最多 500 个 WebSocket 连接，同一 IP 最多 10 个。
- 每个连接消息频率约 8 条/秒，允许 40 条突发；超限直接断开。
- 服务端每 30 秒发一次 WebSocket ping；未进入房间的连接空闲 5 分钟会被关闭。
- 同一 IP 连续 10 次加入失败后，会被限速 60 秒。

如果前面加了 Nginx/Caddy，需要把 `X-Forwarded-For` 设置为真实客户端地址（`deploy/nginx-art-robbery.conf` 里用的是 `$remote_addr`，会覆盖客户端伪造的值），按 IP 的限制才能识别真实来源；同机反代会自动信任来自 127.0.0.1 的转发头，跨机反代需设置 `TRUST_PROXY=1`。

这些数值集中在 `server/src/limits.ts` 和 `server/src/rooms.ts` 顶部的常量里，按机器配置调整即可。

Nginx 只监听 8787，不占用 80/443；本机 Node 只绑定 127.0.0.1:8788。

> 当前配置只提供 HTTP，没有 TLS；公开分享前建议配置域名和证书，否则会话 token 和牌局内容在传输中是明文。

首次部署或修改 Nginx 配置：

```bash
sudo apt-get install -y nginx
sudo cp deploy/art-robbery.service /etc/systemd/system/art-robbery.service
sudo cp deploy/nginx-art-robbery.conf /etc/nginx/sites-available/art-robbery
sudo ln -sf /etc/nginx/sites-available/art-robbery /etc/nginx/sites-enabled/art-robbery
sudo rm -f /etc/nginx/sites-enabled/default
sudo systemctl daemon-reload
sudo systemctl restart art-robbery
sudo nginx -t
sudo systemctl restart nginx
curl -s http://127.0.0.1:8787/health
```

本机开发时 Nginx 会占用 8787；跑 `npm run dev` 前先 `sudo systemctl stop nginx`，或给 dev 服务器换端口并设置 `VITE_WS_URL`。

日常更新代码后的固定流程：

```bash
cd /home/ubuntu/steal
npm run typecheck
npm test
npm run build
sudo systemctl restart art-robbery
curl -s http://127.0.0.1:8787/health
```

### systemd 常驻

已提供 `deploy/art-robbery.service`：

```bash
sudo cp deploy/art-robbery.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now art-robbery
sudo systemctl status art-robbery
journalctl -u art-robbery -f
```

unit 里的 Node 路径是当前 nvm 版本（`v22.23.2`）；升级 Node 后需要同步修改 `ExecStart`。

Nginx 配置在 `deploy/nginx-art-robbery.conf`。修改后先 `sudo nginx -t`，通过再 `sudo systemctl reload nginx`。当前配置还限制了 `/ws` 握手频率（5 次/秒、突发 10 次）和每 IP 12 条 WebSocket、20 r/s HTTP 请求，并只允许 `127.0.0.1`/`::1` 访问 `/health`；外部监控需要把监控 IP 加进 `allow` 列表。

房间和对局保存在内存里，**服务重启会清空所有房间**。如需长期保留，可以后续把房间快照落到 SQLite/Redis。

## 已实现规则

- 2–5 人，固定 4 轮（素描 / 雕塑 / 古董 / 画作），每轮 9 枚圆片。
- 55 张牌：数字 0–5 各 6 张、老板 6 张、看门狗 6 张、贪心贼 7 张。
- 回合三步：出 1 张牌 → 拿 1 枚圆片 → 补 1 张牌；手牌始终 5 张。
- 数字牌：中央同值圆片任选一枚；如果这些圆片的数值和白点完全相同，则自动拿取，不再询问；中央没有则从其他玩家手里抢；没有目标就无事发生。
- 老板牌：拿老板圆片（可从中央或别人手里拿）；轮末没有同轮 4/5 则回盒。
- 看门狗：拿走狗；被抢时可选择交狗保圆片，或交圆片留狗。
- 贪心贼：从中央任取一枚，包括老板圆片，但不能抢人；如果中央剩下的圆片在种类、数值和白点上完全一样，则自动拿第一枚。
- 轮末：老板检查、圆片扣放、手牌保留、牌堆不洗、持狗者下一轮先手。
- 终局：3–5 人白点最少者出局（并列一起出局）；2 人局改为扣 10 分；再比战利品总分，平分比白点。

### 实现中的判断

规则书没有写死的地方，按以下默认实现，并在代码里集中成可改的数据/逻辑：

- 每轮圆片构成为 `0,1,2,3,3,3,4,5 + 老板`；官方规则书图示只明确了第 1 轮，后三轮按同构实现。
- 白点分布：第 1 轮 `0=2`；第 2–4 轮 `0=2, 1=1`。这是根据官方图示和中文讲解视频推断的，集中在 `shared/src/data.ts` 的 `ALIBI_DOTS`，拿到实物后可直接改表。
- 数字牌不能拿老板圆片；老板牌可以抢别人手里的老板圆片。
- 2 人局罚分按“扣 10 分，但不超过战利品总分”实现。
- 2 人局白点并列最少时，双方都扣分（规则书未规定）。
- 对手的圆片在数字版中公开显示；实体版是扣放，但获取过程本来就是公开信息。
- 第 1 轮没人拿狗时，下一轮由上一轮先手继续先手，狗留在中央。
- 掉线：普通出牌者掉线 12 秒后自动出牌；待决策者掉线 6 秒后自动选第一项；看门狗待决策 20 秒后默认交出圆片；大厅掉线座位保留 90 秒。

## 设计说明

### 视觉：编辑现代主义

参照 Pentagram / COLLINS 一类顶级平面设计公司的编辑设计语言，而不是“桌游皮肤”：

- 瑞士网格、严格对齐、超大字号、极少装饰。
- 黑 / 米白 / 品牌红三色骨架，四轮用金、钴蓝、赭红、森林绿区分。
- 卡牌是排版作品：居中大数字、细边框；特殊牌用几何 SVG 图标和大号中文名，不显示角标和英文标签。
- 圆片是圆形信息件：大数值、轮次色外环、白点直接画在底部。
- 所有牌面由 React 组件按数据渲染，改数值/白点不需要重新出图。

### 动作可读性

- 电脑端与手机一致：顶部对手得分圆片、中间中央牌桌、底部自己的手牌与赃物。桌面尺寸更大、信息更宽松；对手的手牌数量不在玩家界面显示。
- 多人座位围绕牌桌展开：2 人时对手在顶部居中；3 人时顶部左右各一个；4 人时顶部居中、左右边缘中间各一个；5 人时顶部左右各一个、左右边缘中间各一个。手机侧边席位压缩成窄条，保留头像、名字、持有物和可点的赃物，不挤压中央九宫格。
- 手机端为单屏上下布局：顶栏、对手条、牌桌和底部手牌都压在 `100dvh` 内，页面不滚动；短屏会自动缩小圆片和手牌。
- 出牌时卡牌从手牌/对手席位先抬升、再飞向牌桌中央；拿片时圆片从固定槽位先单独抬起、短暂停顿，再飞向拿片者的得分区，目标圆片等飞行到位后才出现。
- 中央圆片固定为从 0 到 5、老板在最后的 3×3 九宫格；被拿走的槽位留空，位置不重排，方便按大小寻找和点击。
- 不再用动作弹窗打断对局；中央牌桌**底部**居中保留最近一句动作（对手显示为“对方”，自己显示为“你”）。右侧不再有动作记录按钮，记录只从顶栏的“最近动作”图标打开，按时间倒序回看 30 条。
- 被抢时受害者席位会震动，圆片/看门狗/老板用红、蓝、金色拖影飞行，并在原位先出现拾取光环；新持有者会有对应颜色的脉冲高亮。
- 看门狗移动时不是普通圆片：一只四条腿会跑、尾巴会摇的小狗会沿弹跳路径跑过去，带“汪!”气泡和一路爪印。
- 每轮清算时，老板圆片没有同轮 4/5 的玩家会在轮末过场里看到“老板失效 · 玩家名”的提示和印章动画；第四轮则在终局弹窗提示。
- 已结束轮次的圆片不再逐个显示数值，而是在各自席位/底部控制台变成**筹码堆**（显示枚数和轮次名，不显示分值）。
- 自己的手牌、当前轮赃物和已封存筹码在底部控制台，始终可见；对手当前轮圆片放大到 52px（手机 44px）并居中。
- 中央牌桌不再显示牌堆、弃牌和老板/看门狗的位置文字，圆片固定九宫格。老板在桌上时牌桌整块偏金色，看门狗在桌上时整块偏钴蓝；被玩家拿走时，该玩家的席位和底部手牌面板整块变成对应颜色，并保留“持有老板 / 持有看门狗”徽章。
- 老板圆片用**内描边**金环，不再向外加投影，视觉尺寸和数字圆片一致。
- 每位玩家当前轮的得分牌按数值从小到大排列，老板圆片排在数字牌之后。数字牌只显示居中数值，没有角标和小黑点。
- 看门狗二选一使用两张大型选项卡：交出看门狗/留下这枚圆片、交出这枚圆片/留下看门狗；卡片渲染到 `document.body`，避免被牌桌右侧状态栏的 `transform` 裁切。
- 轮到谁出牌用多层提示：牌桌顶栏的大号回合条、当前席位的红色脉冲环和“出牌中”标签、自己底部面板的红边和“轮到你出牌”徽章；非当前回合的手牌会降亮度。
- 底部自己的区域：左侧当前轮得分牌，中间手牌，下方单独一行放已封存筹码；手牌上的英文标签、英文牌名和 B/D/G 字母都移除了。
- 打出数字牌时，如果中央同值圆片的数值和白点完全一样，会自动拿一枚，不再让玩家做无意义的选择。
- 终局计分在总分下为每位玩家列出素描/雕塑/古董/画作四段赃物得分。
- 桌面端把轮次标签和回合状态放到牌桌左右两侧，中央只保留 3×3 圆片；圆片会按剩余高度缩放，矮窗口下也不会上下裁切。
- 全部动作都有 Web Audio 合成音效：出牌、拿片、抢牌、看门狗（交狗/留狗）、老板（拿到/保住/丢失）、轮次、开局发牌、提示、倒计时、复制、重连、胜负；顶栏可一键静音。
- 大厅和房间等待播放背景音乐 `lobby-covert-affair.mp3`（96kbps，流式播放）；进入游戏后继续播放但降低音量，结算页再渐强回正常水平。直接刷新到结算页时，从三个预设进度点之一开始。
- 其他音效保持短促轻量，避免和朋友语音或快捷语互相盖住。

### 交互与动效：按 `apple-design.md`

- **清晰**：任何时刻都能看到轮到谁、自己该做什么、上一动作发生了什么；待决策的圆片会脉冲高亮，只有合法目标可点。
- **谦让**：界面用米白和细线退到背景；红/黑只留给当前回合和关键动作。
- **纵深**：弹层、回合过场、发牌和圆片入场用同一套缓动；动效只解释“什么从哪来、到哪去”。
- **直接操作与反馈**：点牌选中、再点打出，双击直接打出；Enter 确认、Esc 取消；出牌、拿片、轮末、终局都有即时状态变化和事件文案。
- **一致**：按钮、输入、卡牌、圆片、弹层共用一套尺寸、圆角、字重和间距 token。
- **无障碍**：语义化按钮、`:focus-visible`、`aria-live` 状态、键盘操作、足够大的触控面积，以及 `prefers-reduced-motion` 下关闭动效。
- **移动端**：整局固定在一屏内，页面不滚动；短屏自动缩小圆片和手牌。

## 快捷语与语音

- 底部玩家面板有一个深色“快捷语”气泡按钮，手机上同样显示文字，不是只有小图标。
- 点开后是 7 条固定短语：

  | ID | 文本 | 语音文件 |
  | --- | --- | --- |
  | `fight` | 不要走，决战到天亮！ | `chat-1.mp3` |
  | `cooperate` | 和你合作真是太愉快了！ | `chat-2.mp3` |
  | `mmgg` | 你是MM还是GG啊？ | `chat-3.mp3` |
  | `offline` | 怎么又断线了，网络怎么这么差呀？ | `chat-4.mp3` |
  | `leave` | 各位不好意思，我要离开会儿！ | `chat-5.mp3` |
  | `praise` | 你打的牌也太好啦！ | `chat-6.mp3` |
  | `hurry` | 快点吧，我等到花儿都谢了。 | `chat-7.mp3` |

- 点击会同时发送文字气泡和对应语音；发送者和房间内其他在线玩家都会看到气泡、听到语音。
- 语音文件在 `client/public/audio/chat-1.mp3` 到 `chat-7.mp3`，取自开源斗地主项目 [palemoky/fight-the-landlord](https://github.com/palemoky/fight-the-landlord)（GPL-3.0）的男声快捷消息。若公开分发本项目，请先确认该音频的授权是否满足你的使用场景，或替换为可商用/可再分发的素材。
- 语音和音效共用同一个 Web Audio 上下文：页面在首次点击/按键时解锁，之后接收方由服务器消息触发也能播放，不需要再点一次；若浏览器仍禁止自动播放，文字气泡不受影响。
- 语音播放遵循顶栏的静音开关；服务端只接受白名单里的快捷语 ID，并做了 800ms 发送间隔限制。

## 终局结算

- 顶部是前三名领奖台，下面按双列展示全部玩家明细：名次/出局、总分、四轮分段赃物、白点、老板、罚分，并带分数条和并列标记；多人局一屏能看到更多对比。
- 2 人局会明确显示 `赃物 54 − 罚分 10 = 44`。
- 被逮捕的玩家显示“赃物总额”和“白点最少，不计名次”，不会混入正常排名。
- 胜者使用金色卡片、皇冠和赢家标签；并列胜者会同时标记。
- 结算页显示准备进度：非房主点“准备下一局”，全部在线玩家准备后房主才能开始；房主也可以“不等了”，用已准备玩家开始，未准备的人回到首页。

## 已知限制

- 房间和对局保存在内存里，服务重启会清空。
- 对连接中的玩家没有强制出牌超时；只对掉线玩家做自动出牌、待决策自动选择和看门狗超时。挂机玩家可能让房间一直等待。
- 没有观战、自由文本聊天和持久化存档；连接、建房、消息和加入失败都有限流。这是面向朋友的私有桌，不是公开大厅。
- 代码已推送到 `origin/main`；远程仓库和凭据已配置。

## 测试与验收

```bash
npm test          # 规则引擎 + 房间 + WebSocket 流程
npm run typecheck # 三个 workspace 的类型检查
npm run build     # shared → server → client
```

已有覆盖：

- 牌库 55 张、四轮圆片 9 枚、数值总和 26。
- 发牌、同值圆片选择、同值同白点自动拿取、抢牌、看门狗两条分支、老板保留/丢失。
- 完整四轮自动对局、终局结果、对手手牌不泄漏。
- 房间创建/加入/满员/重名/令牌重连。
- WebSocket 建房、加入、开局、出牌的真实消息流，以及每 IP 连接/建房、消息洪泛和加入失败限流。

手工验收路径：两个浏览器窗口 → 一个建房、一个用房间码加入 → 房主开始 → 出牌、选圆片、终局结算 → 再来一局。手机端再用同一局验证单屏不滚动、快捷语按钮和九宫格点击。

## 运维

- 健康检查：`GET /health` 返回房间数、在线玩家数、uptime；Nginx 只允许 `127.0.0.1`/`::1` 访问。
- 静态资源：`/assets/*` 长缓存，`index.html` no-cache。
- 安全响应头：CSP、`X-Content-Type-Options`、`Referrer-Policy`、`X-Frame-Options`。
- 房间清理：未开始大厅 5 分钟无活动、已结束房间 5 分钟无操作会被回收；所有玩家掉线的牌局连续 10 分钟没有进展才回收；大厅掉线座位 90 秒后移除。
- 服务日志：`journalctl -u art-robbery -f`；重启后房间清空是预期行为。
