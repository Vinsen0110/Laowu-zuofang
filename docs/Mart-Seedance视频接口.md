# Mart（APIMart）Seedance 视频接口整理

整理日期：2026-12-01。来源是 APIMart 官方文档（本机要走 Clash 代理才能打开）：

- 2.0：https://docs.apimart.ai/cn/api-reference/videos/seedance-2-0/generation.md
- 2.5：https://docs.apimart.ai/cn/api-reference/videos/seedance-2-5/generation.md
- 2.5 Flash：https://docs.apimart.ai/cn/api-reference/videos/seedance-2-5-flash/generation.md
- 查任务：https://docs.apimart.ai/cn/api-reference/tasks/status.md
- 上传图片：https://docs.apimart.ai/cn/api-reference/uploads/images.md
- 价格：https://apimart.ai/zh/model/doubao-seedance-2-0 等模型页

文档会变，接之前再核对一次。以下都是文档上写的，**还没有真实调用过**。

## 1. 模型（2.0 及以上）

| 请求里的 model | 说明 | 分辨率 | 时长 | 参考上限 |
| - | - | - | - | - |
| `seedance-2.0` | 标准版 | 480p / 720p / 1080p / 4k | 4–15 秒 | 图 9、视频 3、音频 3 |
| `seedance-2.0-fast` | 快速版，功能同标准版 | 480p / 720p | 4–15 秒 | 同上 |
| `seedance-2.0-mini` | 迷你版，提示词不限字数 | 480p / 720p | 4–15 秒 | 同上 |
| `seedance-2.5` | 新一代，有样片模式 | 480p / 720p / 1080p / 4k | 4–30 秒，或 -1 自动 | 图 30、视频 10、音频 10 |
| `seedance-2-5-flash` | 2.5 快速版（**注意是横杠写法**，`seedance-2.5-flash` 不认） | 480p / 720p | 4–30 秒，或 -1 | 图 10（含首尾帧）、视频 5、音频 5 |

注：2.0 文档参数表写 4–15 秒，底部对比表写 5–15 秒，以实测为准。

## 2. 接口流程（异步）

1. **提交**：`POST https://api.apimart.ai/v1/videos/generations`，`Authorization: Bearer <Key>`，JSON。
   返回 `{"code":200,"data":[{"status":"submitted","task_id":"task_..."}]}`。
2. **查询**：`GET https://api.apimart.ai/v1/tasks/{task_id}`，建议 5–15 秒查一次。
   `data.status`：`pending` 排队 / `processing` 生成中 / `completed` 成功 / `failed` 失败。
3. **取结果**：`data.result.videos[0].url[0]`（**url 是数组**）。文档说是平台转存后的长期地址。
   `data.cost` 是实扣美元，`data.result.videos[0].last_frame_url` 是尾帧图（提交时要传 `return_last_frame: true`）。
   失败时 `cost` 为 0（已全额退款），原因在 `data.error.message`。

## 3. 请求参数

| 参数 | 说明 |
| - | - |
| `model` | 见上表 |
| `prompt` | 文生视频必填。2.5 / Flash 可以写 `@图片1`、`@视频1`、`@音频1` 指代参考素材（按数组顺序从 1 起）。上限 4000 字，建议 500 字内 |
| `duration` | 秒，整数。不传按 5 秒 |
| `size` | 比例：`16:9` `9:16` `1:1` `4:3` `3:4` `21:9` `adaptive`（跟随输入图）。2.0 默认 16:9，2.5 默认 adaptive。2.5 也接受 `aspect_ratio` |
| `resolution` | `480p` / `720p` / `1080p` / `4k`（小写 k，`2k`/`2160p` 报错） |
| `generate_audio` | 是否生成声音，默认 `true` |
| `seed` | 随机种子，可选 |
| `return_last_frame` | 返回尾帧图，用于接着生成下一段 |
| `watermark` | 2.5 / Flash：是否加「AI 生成」水印，默认 false |
| `output_format` | 2.5 / Flash：`mp4`（默认）/ `mov` |
| `omni_reference_task_type` | 2.5 / Flash：`auto` / `reference` / `edit` / `extend`，显式指定时提交阶段就会校验，不合格直接 400、不扣费 |
| `draft` / `draft_task_id` | 仅 2.5：先出 480p 样片，满意后用样片任务号出 1080p / 4k 正式片（3 天内有效） |
| `tools` / `web_search` | 联网搜索 |
| `nsfw_check` | 提交前先审核提示词和图片，命中返回 400 |

### 宽高比 `size`

- 可选值：`16:9` `9:16` `1:1` `4:3` `3:4` `21:9` `adaptive`。2.5 / Flash 也接受字段名 `aspect_ratio`。
- 默认值：2.0 系列是 `16:9`，2.5 / Flash 是 `adaptive`。所以每次都明确传，不靠默认。
- 只能用 `adaptive` 的情况：首帧 / 首尾帧（2.5 / Flash 文档写明；2.0 没写，先也按 adaptive，实测时验证）、视频编辑、视频延长。
- 文生视频、全能参考：7 个值都能用。
- 输入图片：宽高比 0.4–2.5，宽和高各 300–6000px。
- 文档没写每种比例在各分辨率下的具体像素，要实测。
- 画布映射：画布的「Auto」= `adaptive`；首帧 / 首尾帧时比例锁定为 Auto。

### 图片怎么传（三种用法）

**首帧**（图生视频）：

```json
{"image_with_roles": [{"url": "https://…/a.jpg", "role": "first_frame"}]}
```

2.0 文档的图生视频例子用的是 `image_urls` 只放一张图。但 2.5 明确说 `image_urls` 一律当参考图，所以首帧统一用 `image_with_roles` 更稳。

**首尾帧**：

```json
{"image_with_roles": [
  {"url": "https://…/first.jpg", "role": "first_frame"},
  {"url": "https://…/last.jpg", "role": "last_frame"}
], "size": "adaptive"}
```

- 首帧、尾帧各最多 1 张。
- 2.5 / Flash 的首帧、首尾帧任务 `size` 只能是 `adaptive`，传别的会报错 `first_frame/last_frame tasks only support ratio=adaptive`。2.0 没写这条，也按 adaptive 处理。

**全能参考**（多模态参考）：

```json
{"image_urls": ["https://…/1.jpg", "https://…/2.jpg"],
 "video_urls": ["https://…/ref.mp4"],
 "audio_urls": ["https://…/bgm.mp3"],
 "prompt": "@图片1 的人物按 @视频1 的动作跳舞，@音频1 作为背景音乐"}
```

- 可以只给图，也可以图 + 视频 + 音频一起给。
- 2.0：参考音频必须配图或视频。2.5 / Flash 可以只给音频。

**互斥规则**：

- 2.0：`image_urls` 和 `image_with_roles` 不能同时用；用了首尾帧就不能带参考视频或音频。
- 2.5 / Flash：同时有视频或音频参考时，首帧和尾帧会自动变成普通参考图。

### 素材要求

- 图片：jpeg/png/webp/bmp/tiff/gif/heic/heif；宽和高都在 300–6000px；宽高比 0.4–2.5；单张小于 30MB。
- 视频：mp4/mov（H.264/H.265）；单个 2–15 秒（2.0）或 2–30 秒（2.5）；总时长有上限；单个 200MB 以内；24–60fps。
- 音频：wav/mp3；单个 15MB 以内；总时长 2.0 不超过 15 秒，2.5 不超过 30 秒。
- 素材必须是公网能下载的链接，或者素材库的 `asset://…`。不支持 base64（文档只在审核说明里提到 base64，生成参数没写）。
- **真人人脸必须先进素材库**（`POST /v1/seedance2/private-avatar/assets`，审核后得到 `asset://`），直接传链接会被内容审核拦截。素材库接口不收费。

### 把画布里的图片变成链接

`POST https://api.apimart.ai/v1/uploads/images`，multipart 的 `file` 字段，返回顶层 `url`。保存 3 天的档在免费额度内不收费，7/15/30 天按大小收费。项目里已有 `uploadApiMartReferenceBlob`（`apimart-api.js`）在用。视频和音频有对应的 `/v1/uploads/videos` 和 `/v1/uploads/audios`。

## 4. 价格（2026-12-01，模型页第一档「黄金价」，按秒计费；用户的 Mart 账号就是黄金档，所以这就是实际成本）

| 模型 | 480p | 720p | 1080p | 4K |
| - | - | - | - | - |
| seedance-2.0 | $0.066 | $0.142 | $0.3544 | $0.722 |
| seedance-2.0-fast | $0.0398 | $0.0856 | — | — |
| seedance-2.0-mini | $0.0182 | $0.039 | — | — |
| seedance-2.5 | $0.0961 | $0.216 | $0.5346 | $0.8609 |
| seedance-2-5-flash | $0.0631 | $0.1419 | — | — |

- 有参考视频时单价更低（带 input 的档），但计费秒数 = 参考视频总时长 + 生成时长。
- 2.5 / Flash 实际按 token 结算、多退少补；`duration: -1` 按 30 秒预扣。
- 失败或被审核拦截全额退款。

## 5. 其他注意

- 1080p / 4K 是 10bit H.265 编码，文件大；部分浏览器或电脑可能播不了，要实测。
- 视频生成要几十秒到几分钟。高峰期容易排队，4K 更容易失败。
- 2.5 的提示词里不要出现「编辑、延长、续写、删除、替换」这类词，会被判成编辑或延长任务，对比例和时长有额外限制，可能失败。

## 6. 项目里怎么接的（2026-12-01，分支 mart-seedance-mini，先只接 2.0 Mini）

- `apimart-api.js`：`APIMART_VIDEO_MODELS`、`apiMartVideoRequestSpec`（三种参考方式、比例锁定、480p/720p、4–15 秒）、`submitApiMartVideo` / `queryApiMartVideo`、`apiMartVideoPrice`（每秒美元成本）。
- 打包文件：`vW` 在火山 Seedance 判断（名字含 seedance 就走火山格式）**之前**先认 Mart 的视频模型，走 `apiMartVideoSubmit` / `apiMartVideoPoll`；8 秒查一次，最多 16 分钟；结果用 `vTe` 下载成本地文件（失败退回链接）。视频设置面板 `nPe` 对 Mart 模型多了「参考方式」、首帧/首尾帧时比例锁定、去掉「智能」时长和水印；Mini 和 fast 一样禁用 1080p。图片节点拖线的「引用生成」菜单加了「视频生成」（选中多张图拖出时一起连上）。
- 服务器：`account/describe.js` 对 `seedance-*` 按秒计费（count = 秒数，unit = "秒"），`account/relay.js` 暂时拒绝带参考视频/音频的请求（这部分 Mart 按输入时长另收费，还没定价）。
- 价格：`account/catalog.js` 每个分辨率一行（`wide`），后台价格表「视频」筛选里是整行一格，填的是**每秒**售价；`deploy/seed-prices.mjs` 预填 480p ¥0.25/秒、720p ¥0.5/秒。
- 测试：`tests/apimart-video.test.mjs`、`tests/account-relay.test.mjs` 末尾一条。
- 还没做：刷新页面后接着等结果（现在刷新前会弹确认）、参考视频/音频、2.0 / 2.5 其他模型、画布价格表里的视频行。
- 界面（2026-12-01 第二轮）：Mart 视频节点的参数改成和生图一样排在工具栏里（`MartVideoBar`：模型+字节 logo、参考方式、分辨率、比例/「跟随图片」、时长拖动条 `MartVideoSeconds`、声音、VIDEO 按钮）；蓝色主题变量在 `theme.css` 的 `--lw-brand-blue-*` / `--lw-video-*` 和第 4 部分；深色模式的按钮覆盖必须写在 `index.html` 的 `@layer theme` 里（分层的 !important 比不分层的优先）。连线菜单高度 164→200，4 项不再滚动；双击菜单顺序：图片输入、视频输入、文本生成、图片生成、视频生成。logo 文件 `icons/bytedance.svg`（simple-icons 图形，按品牌四色上色）。
- 工程保存（2026-12-01 修）：原来保存只把图片写进工程文件夹，视频节点只留了失效的 blob: 地址，重新打开就播不了。现在保存时视频写进 `生成视频/`（上传的进 `上传视频/`），打开时读回；修复前保存的工程打开时用 storageKey 从浏览器的 media_files 存储里找回（`lwSaveVideoNode` / `lwLoadVideoNode`）。注意视频在 media_files（`uA`/`Og`），图片在 image_files（`Sw`/`Xl`），别混用。
- 2026-12-01 接全五个模型：`seedance-2.5`、`seedance-2-5-flash`、`seedance-2.0`、`seedance-2.0-fast`、`seedance-2.0-mini`。各自的分辨率、最长时长、全能参考图数、每秒价格都在 `apimart-api.js` 的 `SEEDANCE_MODELS` 表里（`apiMartVideoOptions` 给画布用），加模型或改价只改这张表。画布的分辨率下拉和时长拖动条按所选模型自动变；切换模型后超出范围的值自动降到该模型的上限。2.5 系列的「智能时长」（-1，Mart 按 30 秒预扣再多退少补）没接。后台价格表每个模型每个分辨率一行，`deploy/seed-prices.mjs` 视频默认约成本 2 倍。
- 2026-12-01 接 MiniMax H3、H3-Max（文档 `.../videos/minimax-h3/generation.md`、`.../minimax-h3/max.md`）。和 Seedance 的差别都写在 `apimart-api.js` 的 `VIDEO_MODELS` 表里：分辨率写法 768P/2K（请求用大写，价格表 spec 用小写）、H3 4–15 秒 / H3-Max 5–15 秒、一定有声（不传 generate_audio，界面不显示声音选项）、提示词必填、首尾帧用 `first_frame_image`/`last_frame_image`、比例字段叫 `aspect_ratio`。图片超过免费张数（H3 5 张、H3-Max 2 张，首尾帧也算）另收每张费：服务器 `describe.js` 算出 `extraImages`，relay 按价格表 spec 为 `image` 的那行每张加收，没填这行价格时拒绝且不扣费；后台价格表每个模型多一行「第 N 张起的图（每张）」。图标 `icons/minimax.svg`（lobe-icons，MIT）。参考视频/音频仍未做。
- 2026-12-01 接 MAGI-2（Sand AI，文档 `.../videos/magi-2/generation.md`，$0.08/秒 黄金价）：固定 1080p（画布上显示成不能点的「1080p」）、4–30 秒、有声音开关、提示词必填；首尾帧用 `first_frame_image`/`last_frame_image`；全能参考最多 10 张图，必须带 `omni_reference_task_type: "reference"`，否则 2 张图会被当成首尾帧。无额外图片费。图标 `icons/sand.svg`（Mart 的 supplier 图标）。
- 已知问题（Mart/MiniMax 侧）：H3-Max 全能参考选 9:16，请求里确实带了 `aspect_ratio: "9:16"`，出片却是 768×768（跟参考图的方形走），与文档不符；Seedance 2.5 同样操作出片正确。待用户决定是否反馈给 Mart。
- 2026-12-01 MAGI-2 按官方面板补齐：首帧/首尾帧也能选比例（跟随图片 / 16:9 / 9:16 / 1:1 / 4:3 / 3:4，没有 21:9；表里 `frameRatio`），种子 `seed`（0–2147483647，留空随机），提示词增强 `enhance_prompt`（默认不传；选开或关会被 Mart 转到官方 SandBase 通道，价格一样）。种子和提示词增强放在工具栏的「高级」按钮（`MartVideoAdvanced`，样式 `theme.css` 的 `.lw-video-advanced*`）。参考视频/音频仍没做。
- 2026-12-01 视频生成成功后，节点 metadata 里存 Mart 任务号 `videoTaskId`（随工程保存），以后找客服直接从 project.json 里查。之前生成的视频没有任务号。
- H3-Max 比例问题已报给 Mart 客服，客服只回了文档原文；已让用户补任务号再问（任务号要用户在 Mart 控制台按时间找）。等回复：要换参数名就改代码；确定不支持就把 MiniMax 全能参考的比例改成「跟随参考图」、不能选。

## 7. 售价（2026-12-01 用户同意，写在 `deploy/seed-prices.mjs`，上线时运行一次填进后台）

规则：Seedance 2.0 / 2.5 的 1080p、4K 约成本 1.5 倍；其他约 2 倍；都向上取到 ¥0.05。成本按黄金价 × 6.7。

| 模型 | 分辨率 | 成本/秒 | 售价/秒 |
| - | - | - | - |
| Seedance 2.0 Mini | 480p / 720p | ¥0.12 / ¥0.26 | ¥0.25 / ¥0.50 |
| Seedance 2.0 Fast | 480p / 720p | ¥0.27 / ¥0.57 | ¥0.55 / ¥1.15 |
| Seedance 2.0 | 480p / 720p / 1080p / 4K | ¥0.44 / ¥0.95 / ¥2.37 / ¥4.84 | ¥0.90 / ¥1.95 / ¥3.60 / ¥7.30 |
| Seedance 2.5 Flash | 480p / 720p | ¥0.42 / ¥0.95 | ¥0.85 / ¥1.95 |
| Seedance 2.5 | 480p / 720p / 1080p / 4K | ¥0.64 / ¥1.45 / ¥3.58 / ¥5.77 | ¥1.30 / ¥2.90 / ¥5.40 / ¥8.70 |
| MiniMax H3 | 768P / 2K | ¥0.38 / ¥0.61 | ¥0.80 / ¥1.25 |
| MiniMax H3-Max | 480P / 768P / 1080P | ¥0.25 / ¥0.38 / ¥0.86 | ¥0.55 / ¥0.80 / ¥1.75 |
| MiniMax H3 Lite（2026-12-02） | 480P / 768P | ¥0.17 / ¥0.27 | ¥0.35 / ¥0.55 |
| MAGI-2 | 1080p | ¥0.54 | ¥1.10 |
| Muse Video（Meta，2026-12-03） | 720p | ¥0.016 | ¥0.04 |

MiniMax 超出免费张数的参考图：H3 每张 ¥0.35（成本 ¥0.15），H3-Max 每张 ¥0.80（成本 ¥0.38），H3 Lite 每张 ¥0.30（成本 ¥0.13，前 5 张免费）。

- 2026-12-02 接 MiniMax H3 Lite（文档 `.../videos/minimax-h3/lite.md`，模型名 `MiniMax-H3-Lite`）：字段和规则同 H3，只有 480P / 768P，4–15 秒，最多 9 张图、前 5 张免费，超出 $0.02/张；成本 480P $0.025/秒、768P $0.04/秒（当时没有会员折扣，`https://api.apimart.ai/api/pricing/model?model=MiniMax-H3-Lite` 可查）。只改了 `VIDEO_MODELS` 表、`APIMART_VIDEO_MODELS`、`display-model-names.js`、`account/describe.js` 的免费张数；售价走 seed-prices 的默认约 2 倍。

普通用户的生成按钮显示「售价 × 秒数 + 超出的图费」，和服务器扣费读同一张价格表（2026-12-01 本地按普通用户身份核对过 5 种组合）。管理员按钮显示的是美元成本，不是售价。后台没填价的模型/分辨率，用户看不到价格也不能生成。

- 2026-12-03 接 Muse Video（Meta，文档 `.../videos/muse-video-ext/generation.md`，模型名 `muse-video-ext`）：固定 720p、总是带声音，2–10 秒（默认 10），提示词必填；最多 9 张参考图，合计不超过 11 MiB，只作参考（没有首帧/首尾帧）；比例 1:1、16:9、9:16、4:3、3:4、3:2、2:3，带图不传比例则跟随图片。成本：原价 $0.00294/秒，会员价 $0.002352/秒（`https://api.apimart.ai/api/pricing/model?model=muse-video-ext` 的 resolution_paid_prices）；2026-12-03 真实测 2 秒扣 $0.004704，与会员价一致（Mart 网页上的 Credits 与美元不是 1:1）。售价 ¥0.04/秒（用户选 2 倍，按分取整）。结果视频在 getapib.org，2 秒视频 40 秒出结果。画布菜单归「Meta」分组（icons/meta.svg，来自 lobe-icons）。
