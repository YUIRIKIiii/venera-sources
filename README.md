# venera-sources

给 [Venera](https://github.com/venera-app/venera) / [VeneraX](https://github.com/Kyosee/VeneraX)
（`io.github.kyosee.venera`）用的自建漫画源集合。

## 收录的源

| 源 | 站点 | 版本 | 说明 |
| --- | --- | --- | --- |
| Hachiraw | hachiraw.net | 1.3.0 | 日漫 RAW，最新 + 人气精选 + 最多浏览 + 34 个题材分类（含排序）+ 服务端搜索 + 账号登录（站点走 Cloudflare 验证） |
| Soraraw | soraraw.net（镜像 soraraw.com / soraraw.site） | 1.2.0 | 日漫 RAW，最新 / 新追加 / 热门 + 34 个题材分类 + 本地搜索 + canva2 乱序图自动还原 + 网页登录（Cloudflare 验证） |
| 包子漫画 | bzmgcn（tw 镜像） | 1.1.1 | 题材 × 地区 × 连载状态 组合浏览 |
| 拷貝漫畫 | manga-copy.com | 1.1.0 | 列表 / 搜索可直接用；章节目录与图片需在「账号 → Cookie 登录」填 Cookie |

## 安装

在 App 的「漫画源 → 添加源仓库」里填入以下任一地址：

```
https://raw.githubusercontent.com/YUIRIKIiii/venera-sources/main/index.json
```

国内网络访问 GitHub 较慢时，可以用 jsDelivr 镜像：

```
https://cdn.jsdelivr.net/gh/YUIRIKIiii/venera-sources@main/index.json
```

添加后刷新源列表即可看到上面列出的所有源（Hachiraw / Soraraw / 包子漫画 / 拷貝漫畫）。

## 发现页 / 分类页：两个源各自独立

关键在于 App 只用**标题**来标识这两个页面，所以标题必须全局唯一，否则后一个源会被前一个顶掉：

- **发现**页的每个标签 = 源里的 `explore[].title`，App 的 `explore_pages` 设置里存的就是这个字符串，
  加载时按标题遍历所有源取**第一个**匹配的（`explore_page.dart`）。
  所以本源故意写成「Hachiraw 最新 / Hachiraw 人气 / Hachiraw 最多浏览」「包子漫画 最新」：两个源若都叫「最新更新」，
  你在发现页勾选两次，两个标签都会显示同一个源的内容。
  Soraraw 同理写成「Soraraw 最新 / Soraraw 新追加 / Soraraw 热门」。
- **分类**页的标签 = 源的 `category.title`，同理写成「Hachiraw 分类」「Soraraw 分类」「包子漫画 分类」。

在 App 里按需勾选即可，两个源互不影响：

- 发现页：点右上角「管理 / Manage」，分别勾选 `Hachiraw 最新`、`包子漫画 最新`，
  它们就是两个独立标签；只勾一个也不会影响另一个源。
- 分类页：点右上角「管理 / Manage → 添加页面」，勾选 Hachiraw、包子漫画，
  两者各占一个独立标签。

## 功能说明

### Hachiraw

> v1.2.0 起站点已从 `hachiraw.win` 迁移到 `hachiraw.net` 并换了整套程序，本源已按新站结构重写。

- **探索**：三个发现页标签：
  - 「Hachiraw 最新」：`/list-manga`（默认按最近更新排序，每页 20 部，翻页 `/list-manga/<页>`），卡片带题材与最新话；
  - 「Hachiraw 人气」：首页「人気マンガ」区块的 10 部编辑精选（单页，站内 `hot.php` 链接已 404，所以直接解析首页区块）；
  - 「Hachiraw 最多浏览」：全站按浏览量排序 `/list-manga?order_by=views`（翻页 `/list-manga/<页>?order_by=views`，共 377 页）。
- **分类**：把站点 `/genres/<slug>` 下 34 个有内容的题材收拢到「分类」页，标签使用中文（动作 / 冒险 / 奇幻 / 恋爱 / 喜剧 / 校园 …），点进去即为该题材的分页列表（`/genres/<slug>/<页>`）。
  顶部有「排序」选项：`最新` / `最多浏览` / `A-Z`，对应站点的 `order_by=lastest / views / name`（可叠加到具体题材，如 `/genres/action/2?order_by=views`）。
  （`doujinshi / anime / Manhua / comic` 等 0 作品分类与重复分类已剔除；`Fantasy`、`Shounen`、`Adventure` 等的大小写按站点原样写进 `categoryParams`。）
- **搜索**：新站服务端搜索可用，直接走 `/list-manga?search=<关键词>`（翻页 `/list-manga/<页>?search=<关键词>`）；
  也支持直接粘贴 `https://hachiraw.net/manga/<slug>` 或章节链接打开。
- **账号登录（v1.3.0 起）**：站点是 CodeIgniter 会话（`ci_session` Cookie），`/login` 表单 POST 到 `/checkLogin`（字段 `username` 可填用户名或邮箱 + `password`）。
  入口：源页面 →「账号」→「登录」：
  - 直接在 Venera 里填账号密码（推荐）：本源向 `/checkLogin` 发 POST 并自动保存返回的会话 Cookie，再用 `/profile` 复核是否登录成功；失败会提示「账号或密码错误」；
  - 或点「Login with webview」在网页里登录/注册：打开 `/login`（可点右上角 `Sign Up` 去 `/register` 注册），窗口不会自动关；登录成功跳回正常页面时自动判定完成并保存 WebView 的 Cookie / localStorage。
  - 退出登录时调用站点 `/logout` 销毁服务端会话（不会删 `cf_clearance`，避免又要重新过盾）。
- **阅读**：章节页为 `/manga/<slug>/chapter-<n>`，图片在 `div.ImageGallery` 的 `img[data-original]`（`cdn.hachiraw.net/uploads/chapters/...`），
  已过滤插在页中的广告图 `https://hachiraw.net/01.png`，并补 `Referer` 请求头。
- **封面**：列表 / 详情页里的封面走 `i0.wp.com/cdn.kumaraw.com` 图片代理（直接请求会 403），
  本源统一改写为 `https://cdn.hachiraw.net/...` 源站地址。
- **Cloudflare**：站点开启了 Cloudflare 挑战（403 + `cf-mitigated: challenge`）。
  Venera 会自动打开 WebView 过一次盾并保存 `cf_clearance`，首次进入发现页 / 详情页时请按提示完成验证即可，之后请求会自动带上 Cookie。

### Soraraw

- **探索**：三个发现页标签：
  - 「Soraraw 最新」：首页 `/` 的全站更新列表（按最近更新排序，48 部/页，翻页 `/page/<页>`）；
  - 「Soraraw 新追加」：`/newest` 新收录的漫画（48 部/页）；
  - 「Soraraw 热门」：`/trending` 的 7 日榜（数据取自 `/top/last7Days.json`，含 18+ 分区，单页）。
- **分类**：把站点 `/genre/<slug>` 下 34 个常见题材收拢到「分类」页，中文标签（奇幻 / 动作 / 冒险 / 恋爱 / 喜剧 / 校园 …），点进去是 `/genre/<slug>/page/<页>` 分页列表。
  （站点自己的 `gakuenseikatsu` / `esuefu` / `josei-manga` 三个题材路由返回 404，分类里已换成能打开的 `gakuen` / `josei`，科幻分类暂缺。）
- **搜索**：站点搜索是纯前端（打开搜索页会拉 `/mangas_1..18.json` 共约 15–18MB，再用 Fuse 在 `name / alt_names / author` 上匹配），本源用同样的分片在本地做子串匹配，按热度（views）降序、每页 30 条。
  也支持直接粘贴 `soraraw.net / soraraw.com / soraraw.site` 的 `/manga/<slug>`、`/works/<slug>` 及章节链接打开。
- **详情**：`/manga/<slug>`，数据取自页面 `__NEXT_DATA__` 的 JSON；章节按 `order` 升序、显示为 `1201話` 这类站点原格式，`jump = true` 的站内失效旧章节会自动过滤。
- **阅读（v1.1.0 起含 canva2 乱序图还原，无需登录即可看第 1 话）**：章节页 `/manga/<slug>/<name>話`。站点图片有一整套自己的加密链路，本源已用纯 JS 复刻：
  先请求 `/config.json` 解出图片 API 主机 → 取 `<apiHost>/<漫画id>/<章节id>.json?t=更新时间` 的加密 JSON → 与 `/fuCkYou!!!` 异或得到每页描述 →
  用 `chapter.uuid` 作密钥的 AES-256-CTR 解出每页 token → 拼成 `https://lh{章节id % 4 + 1}.rawcontent.top/c<章节id>/<页>_<图id>.<扩展名>` 直链（`rawcontent.top` 国内可直接访问，无需走 googleusercontent）。
  **canva2 图还原**：站点大多数章节（包括第 1 话）的源站整页图是「8×8 切块乱序 + 每块随机 0°/180°（方形块 0–90–180–270°）旋转」的，网页端靠 `soraraw.wasm` 在 canvas 上还原。
  本源把同一算法（`sha256(章节id + SALT)` 派生种子 → mulberry32 洗牌切块与旋转 → 按映射拼回整页）用纯 JS 写进 `onImageLoad` 的 `modifyImage` 脚本（调用 Venera 的 `Image.copyRange / copyAndRotate90 / fillImageAt / fillImageRangeAt`），App 里直接把整页还原后再显示；
  旧式 `mode = image` 章节（例如部分早期话）原图直出不处理。还原结果会写入 Venera 图片缓存，同一页再次打开不会重复计算。
  `mode = spoiler` 的剧透/文字页（如「1202話ネタバレ」）没有图片，打开会直接提示。
- **Cloudflare**：与 Hachiraw 一样站点开着 Cloudflare 挑战（403 + `cf-mitigated: challenge`），首次进入发现页 / 详情页时按提示在 WebView 里过一次盾即可。
- **账号登录（v1.2.0 起）**：站点没有密码表单，只支持 Firebase 的 Google 登录 / 匿名登录。
  入口：源页面 →「账号」→「登录」→「Login with webview」。窗口打开站点首页后不会自动关：
  1. 点右上角「ログイン」→ 选 `Googleで続行`（Google 登录）或 `匿名で続行`（匿名）；
  2. 登录成功后点右上角用户图标 →「マイページ」；
  3. 页面标题变为「マイページ」时 Venera 判定登录成功，保存 WebView 的 localStorage / Cookie 并关闭窗口。
  > 不要把打开地址改成 `/profile` 或只按 URL 判断：未登录访问 `/profile` 会先渲染一瞬「マイページ」再跳回首页，窗口会一闪即关（这也是之前“验证跳转太快”的原因）。
  站点登录态只存在 WebView 的 localStorage（`firebase:authUser:*`），不影响本源匿名抓图（第 1 话及所有章节本来就不需要登录）。

### 包子漫画

- **探索**：发现页标签为「包子漫画 最新」，原来平铺的 10 个入口全部整合进「分类」。
- **分类**：`题材` 一栏是站点的 26 个题材（全部 / 恋爱 / 纯爱 / 古风 / 异能 …）；
  进入题材列表后，顶部还有两个选项：
  - **地区**：全部 / 国漫 / 日漫 / 韩漫 / 欧美
  - **状态**：全部 / 连载中 / 已完结
  三个维度可以自由组合，例如「韩漫 + 已完结 + 恋爱」。
- **搜索**：站点 `/search?q=` 直接可用。
- **阅读**：走 `tw.bzmgcn.com` 镜像，`language=cn` 拿简体书名。

## 已知限制

- **包子漫画的书名靠详情接口取简体**：列表接口与详情接口都能指定 `language=cn`，
  本源的详情页会额外请求 `https://tw.bzmgcn.com/api/bzmhq/comic?comic_id=<id>&language=cn`
  拿简体书名、简介、题材、地区、状态；该接口不可用时回退到页面里的 `og:novel:*` 元信息。
- **包子漫画不走官方域名**：`cn.` / `www.` 对阅读页启用了 gatekeeper 工作量证明
  （SHA-256 PoW + 浏览器指纹），纯 JS 请求无法通过，因此统一走 tw 镜像。
- **Hachiraw 换了域名与程序**：旧站 `hachiraw.win` 已失效，旧格式链接 `https://hachiraw.win/manga-xxx/` 不再支持，新格式为 `https://hachiraw.net/manga/<slug>`。
- **Hachiraw 详情页章节以站内收录为准**：站点对部分长篇只保留了较新的一部分章节（例如海贼王详情页只列出第 999–1196 话），本源按页面列出的章节解析，不会补全缺失章节。
- **Hachiraw 需要过一次 Cloudflare 验证**：若请求返回 403（可能被 Cloudflare 拦截），重新打开页面完成 WebView 验证或稍后重试即可。
- **Hachiraw 账号密码登录依赖 Cloudflare 已通过**：直接 POST `/checkLogin` 前，Venera 的会话里需要有站点的 `cf_clearance`；如果还没过盾会收到提示，请先打开一次 Hachiraw 的发现页 / 详情页按提示完成验证再登录，或者改用「Login with webview」（网页窗口里会自己走盾、也能注册新号）。
- **Hachiraw 网页登录的判定**：登录窗口只有在离开 `/login`、`/register`、`/checkLogin`、`/subcribe` 及 Cloudflare 验证页并回到站内正常页面时才判定成功；若在登录页没登录就点左上角 Logo 回首页，会被当成成功（Venera 只能拿到 URL 与标题，无法读取 Cookie），所以稳妥起见建议用账号密码登录。
- **Hachiraw 退出登录会销毁服务端会话**：`logout` 调 `/logout` 让服务端会话失效（并保留 `cf_clearance`，避免又要重新过盾）；若站点返回新的 `ci_session`，Venera 的 Cookie 仓库会自动更新。
- **Soraraw 的搜索是本地匹配**：不做 Fuse 模糊纠错，只匹配 标题 / 别名 / 作者 的子串；每换一个关键词都会重新拉取约 15–18MB 的 `/mangas_*.json`（站点自己开搜索页也会拉这些），首次搜索会慢几秒，命中后同关键词翻页走内存缓存。
- **Soraraw 第 1 话不需要登录**：站点阅读接口匿名就能拿到全部页（例如「暗殺者一家の養女になりました」第 1 话共 101 页，直链全部 200）。之前「不登录看不了第 1 话」实际是 canva2 乱序切块没还原（或走 googleusercontent 线路被墙）导致页面空白/乱码；v1.1.0 起本源在本地用 `modifyImage` 还原，不再依赖登录或 Google 线路。
- **Soraraw canva2 每页首次加载会多花一点时间还原**：`modifyImage` 在独立 JS 隔离区跑纯 JS 版 SHA-256 + 切块搬运，页面首次打开要多几百毫秒，之后走 Venera 图片缓存直接显示（若清除图片缓存会重新还原）。
- **Soraraw 剧透页与失效章节**：`mode = spoiler` 的剧透/文字页（如「1202話ネタバレ」）没有图片；`jump = true` 的旧章节链接点开 404，本源已从章节目录过滤。
- **Soraraw 部分题材路由 404**：站点 `/genres.json` 里虽然有 `gakuenseikatsu` / `esuefu` / `josei-manga`，但对应 `/genre/<slug>` 页面是 404，分类里已避开（科幻分类暂缺）。
- **Soraraw 同样需要过一次 Cloudflare 验证**：第一次打开某个列表 / 详情时可能弹 WebView，完成验证后会自动带上 `cf_clearance`。
- **Soraraw 的网页登录态留在 WebView 里**：站点用 Firebase，登录信息只写在 WebView 的 localStorage 中，不产生 Cookie。Venera 的「退出登录」只清 Venera 这边的登录标记（源码里的 `logout` 是空操作，避免误删 `cf_clearance`）；WebView 里仍保持上次的站点账号，再次点「Login with webview」时只需在首页点用户图标 →「マイページ」即可重新完成。需要换号时要先清掉 App 的 WebView 站点数据（或先在外部浏览器/站点里退出），再走一遍网页登录。
- 所有源都要求 App 版本 ≥ 1.6.0（分类页 / `categoryComics` 依赖该版本）。

## 自定义

源文件就是普通 JS，直接改 `xxx.js` 即可：

- 题材增删：改 `category.parts[0].categories` 与一一对应的 `categoryParams`。
- Hachiraw 新增题材时，把站点 `https://hachiraw.net/genres/<slug>` 里的 slug 填进 `categoryParams`（注意大小写，如 `Fantasy`、`Shounen`），并在 `categories` 对应位置加中文名。
- Soraraw 新增题材时，slug 取自 `https://soraraw.net/genres.json`（`name` 是日文名、`slug` 是路由段），先用 `https://soraraw.net/genre/<slug>` 实测页面能打开再填进 `categoryParams`，并在 `categories` 对应位置加中文名。
- 包子漫画的题材参数取自站点 `/classify` 页的 `type=` 值（拼音），
  地区 / 状态取自同页的 `region=`、`state=`。
- 改完记得同步提升文件内的 `version` 与 `index.json` 中的 `version`，
  App 靠它判断是否需要更新源。
