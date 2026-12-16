# venera-sources

给 [Venera](https://github.com/venera-app/venera) / [VeneraX](https://github.com/Kyosee/VeneraX)
（`io.github.kyosee.venera`）用的自建漫画源集合。

## 收录的源

| 源 | 站点 | 版本 | 说明 |
| --- | --- | --- | --- |
| Hachiraw | hachiraw.net | 1.2.0 | 日漫 RAW，最新更新 + 34 个题材分类 + 服务端搜索（站点走 Cloudflare 验证） |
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

添加后刷新源列表即可看到「Hachiraw」与「包子漫画」。

## 发现页 / 分类页：两个源各自独立

关键在于 App 只用**标题**来标识这两个页面，所以标题必须全局唯一，否则后一个源会被前一个顶掉：

- **发现**页的每个标签 = 源里的 `explore[].title`，App 的 `explore_pages` 设置里存的就是这个字符串，
  加载时按标题遍历所有源取**第一个**匹配的（`explore_page.dart`）。
  所以本源故意写成「Hachiraw 最新」「包子漫画 最新」：两个源若都叫「最新更新」，
  你在发现页勾选两次，两个标签都会显示同一个源的内容。
- **分类**页的标签 = 源的 `category.title`，同理写成「Hachiraw 分类」「包子漫画 分类」。

在 App 里按需勾选即可，两个源互不影响：

- 发现页：点右上角「管理 / Manage」，分别勾选 `Hachiraw 最新`、`包子漫画 最新`，
  它们就是两个独立标签；只勾一个也不会影响另一个源。
- 分类页：点右上角「管理 / Manage → 添加页面」，勾选 Hachiraw、包子漫画，
  两者各占一个独立标签。

## 功能说明

### Hachiraw

> v1.2.0 起站点已从 `hachiraw.win` 迁移到 `hachiraw.net` 并换了整套程序，本源已按新站结构重写。

- **探索**：发现页标签为「Hachiraw 最新」，对应 `/list-manga`（默认按最近更新排序，每页 20 部，翻页 `/list-manga/<页>`），卡片带题材与最新话。
- **分类**：把站点 `/genres/<slug>` 下 34 个有内容的题材收拢到「分类」页，标签使用中文（动作 / 冒险 / 奇幻 / 恋爱 / 喜剧 / 校园 …），点进去即为该题材的分页列表（`/genres/<slug>/<页>`）。
  （`doujinshi / anime / Manhua / comic` 等 0 作品分类与重复分类已剔除；`Fantasy`、`Shounen`、`Adventure` 等的大小写按站点原样写进 `categoryParams`。）
- **搜索**：新站服务端搜索可用，直接走 `/list-manga?search=<关键词>`（翻页 `/list-manga/<页>?search=<关键词>`）；
  也支持直接粘贴 `https://hachiraw.net/manga/<slug>` 或章节链接打开。
- **阅读**：章节页为 `/manga/<slug>/chapter-<n>`，图片在 `div.ImageGallery` 的 `img[data-original]`（`cdn.hachiraw.net/uploads/chapters/...`），
  已过滤插在页中的广告图 `https://hachiraw.net/01.png`，并补 `Referer` 请求头。
- **封面**：列表 / 详情页里的封面走 `i0.wp.com/cdn.kumaraw.com` 图片代理（直接请求会 403），
  本源统一改写为 `https://cdn.hachiraw.net/...` 源站地址。
- **Cloudflare**：站点开启了 Cloudflare 挑战（403 + `cf-mitigated: challenge`）。
  Venera 会自动打开 WebView 过一次盾并保存 `cf_clearance`，首次进入发现页 / 详情页时请按提示完成验证即可，之后请求会自动带上 Cookie。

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
- 两个源都要求 App 版本 ≥ 1.6.0（分类页 / `categoryComics` 依赖该版本）。

## 自定义

源文件就是普通 JS，直接改 `xxx.js` 即可：

- 题材增删：改 `category.parts[0].categories` 与一一对应的 `categoryParams`。
- Hachiraw 新增题材时，把站点 `https://hachiraw.net/genres/<slug>` 里的 slug 填进 `categoryParams`（注意大小写，如 `Fantasy`、`Shounen`），并在 `categories` 对应位置加中文名。
- 包子漫画的题材参数取自站点 `/classify` 页的 `type=` 值（拼音），
  地区 / 状态取自同页的 `region=`、`state=`。
- 改完记得同步提升文件内的 `version` 与 `index.json` 中的 `version`，
  App 靠它判断是否需要更新源。
