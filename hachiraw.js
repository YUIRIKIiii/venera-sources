/**
 * Hachiraw (https://hachiraw.net/) 漫画源
 * 适配 Venera / VeneraX (io.github.kyosee.venera)
 *
 * 说明（v1.2.0 起因站点已从 hachiraw.win 迁移到 hachiraw.net 并整套更换程序，URL 结构全部重写）：
 * - 站内结构：最新列表 /list-manga/<page>（默认按最近更新排序）、题材
 *   /genres/<slug>/<page>、服务端搜索 /list-manga?search=<kw>（翻页为
 *   /list-manga/<page>?search=<kw>）、详情 /manga/<slug>、章节
 *   /manga/<slug>/chapter-<n>。
 * - 发现页标签以 explore 页 title 为唯一标识（全局唯一），因此带源名前缀，
 *   避免与其它源的标签互相覆盖。
 * - 章节图片在 div.ImageGallery 的 <img data-original="...">，只保留
 *   /uploads/chapters/ 下的图（站内广告图 https://hachiraw.net/01.png 需过滤）。
 * - 封面在列表/详情页里走 i0.wp.com/cdn.kumaraw.com 图片代理（直接请求会 403），
 *   本源统一改写成 https://cdn.hachiraw.net/... 源站地址。
 * - 站点启用了 Cloudflare 挑战（cf-mitigated: challenge）：Venera 会自动打开
 *   WebView 过一次盾并保存 cf_clearance，首次进入发现页时请按提示完成验证。
 */
class Hachiraw extends ComicSource {
    name = "Hachiraw"
    key = "hachiraw"
    version = "1.2.0"
    minAppVersion = "1.6.0"
    // 源更新检测地址（指向源库中本文件的 raw 链接）
    url = "https://raw.githubusercontent.com/YUIRIKIiii/venera-sources/main/hachiraw.js"

    base = "https://hachiraw.net"

    get headers() {
        return {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "ja,en;q=0.8,zh-CN;q=0.6",
            "Referer": this.base + "/",
        }
    }

    async fetchHtml(url) {
        let res = await Network.get(url, this.headers)
        if (res.status !== 200) {
            let tip = res.status === 403 ? "（可能被 Cloudflare 拦截，请重试或先在 WebView 里过一次盾）" : ""
            throw `请求失败 ${res.status}${tip}: ${url}`
        }
        return res.body
    }

    // 取绝对 URL
    abs(path) {
        if (!path) return ""
        if (path.startsWith("http")) return path
        if (path.startsWith("//")) return "https:" + path
        if (path.startsWith("/")) return this.base + path
        return this.base + "/" + path
    }

    // 解码 HTML 实体（数字实体先解，&amp; 放最后避免二次解码）
    decode(s) {
        return (s || "")
            .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
            .replace(/&nbsp;/gi, " ")
            .replace(/&quot;/gi, '"')
            .replace(/&apos;/gi, "'")
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&amp;/gi, "&")
    }

    // 去标签 + 解码 + 压缩空白（用于标题、单行文本）
    strip(s) {
        return this.decode((s || "").replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ")
            .trim()
    }

    // 多行文本（简介）：保留 <br> / </p> 的换行
    textBlock(s) {
        let t = (s || "")
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<\/p>/gi, "\n")
            .replace(/<[^>]+>/g, "")
        return this.decode(t)
            .replace(/\r/g, "")
            .replace(/[ \t]+\n/g, "\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim()
    }

    // 封面地址归一化：i0.wp.com/cdn.kumaraw.com/... -> cdn.hachiraw.net/...
    coverUrl(u) {
        if (!u) return ""
        u = this.decode(u).trim()
        // https://i0.wp.com/cdn.kumaraw.com/uploads/tmp/mangacover/xxx.jpg?resize=...
        let m = u.match(/^https?:\/\/(?:i\d\.wp\.com\/)?cdn\.kumaraw\.com\/([^?#]+)/)
        if (m) return "https://cdn.hachiraw.net/" + m[1]
        // 其它 iN.wp.com 代理：还原成源站
        let m2 = u.match(/^https?:\/\/i\d\.wp\.com\/([^/]+)\/([^?#]+)/)
        if (m2) return "https://" + m2[1] + "/" + m2[2]
        if (u.startsWith("//")) return "https:" + u
        return u
    }

    /**
     * 解析列表页（/list-manga、/genres/<slug>、搜索结果页共用）
     * 每个条目：<div class="top-15 ng-scope" ng-repeat="Series in vm.Directory ...">
     *   封面 <a class="SeriesName" href="/manga/<slug>"><img src="...">
     *   标题 <a class="SeriesName ng-binding" ... ng-bind-html="Series.s"><b>标题</b></a>
     *   题材 <a href="javascript:void(0)">アクション</a> ...
     *   最新话 <a href="/manga/<slug>/chapter-<n>">第N話</a> + <span class="GrayLabel">· dd/mm/yyyy</span>
     */
    parseList(html) {
        let comics = []
        let seen = new Set()
        let parts = html.split(/<div class="top-15 ng-scope"/)
        for (let i = 1; i < parts.length; i++) {
            let block = parts[i]
            let linkM = block.match(/href="(\/manga\/[A-Za-z0-9-]+)"/)
            if (!linkM) continue
            let path = linkM[1]
            if (seen.has(path)) continue
            seen.add(path)

            let titleM = block.match(/ng-bind-html="Series\.s"[^>]*>([\s\S]*?)<\/a>/)
            let title = titleM ? this.strip(titleM[1]) : path

            let imgM = block.match(/<img[^>]+src="([^"]+)"/)
            let cover = imgM ? this.coverUrl(imgM[1]) : ""

            // 列表卡片里的题材链接都是 javascript:void(0)
            let tags = []
            let gRe = /href="javascript:void\(0\)"[^>]*>([\s\S]*?)<\/a>/g
            let gm
            while ((gm = gRe.exec(block)) !== null) {
                let t = this.strip(gm[1])
                if (t && tags.indexOf(t) < 0) tags.push(t)
            }

            // 最新话 + 更新日期
            let sub = []
            let chM = block.match(/href="\/manga\/[^"]+\/chapter-[^"]+"[^>]*>([\s\S]*?)<\/a>/)
            if (chM) {
                let chTitle = this.strip(chM[1])
                if (chTitle) sub.push(chTitle)
            }
            let dateM = block.match(/class="GrayLabel[^"]*"[^>]*>([\s\S]*?)<\/span>/)
            if (dateM) {
                let d = this.strip(dateM[1]).replace(/^·\s*/, "")
                if (d) sub.push(d)
            }

            comics.push(new Comic({
                id: path, // 形如 /manga/one-piece
                title: title,
                cover: cover,
                subTitle: sub.join(" · "),
                tags: tags,
                description: "",
            }))
        }
        return comics
    }

    // 列表分页最大页（分页条上的 data-ci-pagination-page 就是总页数）
    parseMaxPage(html) {
        let max = 1
        let re = /data-ci-pagination-page="(\d+)"/g
        let m
        while ((m = re.exec(html)) !== null) {
            let n = parseInt(m[1])
            if (n > max) max = n
        }
        return max
    }

    async loadList(url) {
        let html = await this.fetchHtml(url)
        return { comics: this.parseList(html), maxPage: this.parseMaxPage(html) }
    }

    latestUrl(page) {
        return page <= 1 ? `${this.base}/list-manga` : `${this.base}/list-manga/${page}`
    }

    genreUrl(slug, page) {
        return page <= 1 ? `${this.base}/genres/${slug}` : `${this.base}/genres/${slug}/${page}`
    }

    searchUrl(keyword, page) {
        let kw = encodeURIComponent(keyword)
        return page <= 1
            ? `${this.base}/list-manga?search=${kw}`
            : `${this.base}/list-manga/${page}?search=${kw}`
    }

    explore = [
        {
            title: "Hachiraw 最新",
            type: "multiPageComicList",
            load: async (page) => this.loadList(this.latestUrl(page || 1)),
        },
    ]

    // 分类页：把站点题材收拢到一处，标签用中文
    category = {
        title: "Hachiraw 分类",
        parts: [
            {
                name: "题材",
                type: "fixed",
                categories: [
                    "全部", "动作", "冒险", "奇幻", "恋爱", "喜剧", "校园",
                    "日常", "剧情", "悬疑", "恐怖", "心理", "超自然", "科幻",
                    "机甲", "运动", "历史", "异世界", "魔法", "后宫", "少年",
                    "青年", "少女", "女性", "性转", "百合", "少女爱", "耽美",
                    "色气", "成人", "成熟", "官能", "短篇", "武道", "悲剧",
                ],
                itemType: "category",
                // 对应 /genres/<slug>/（站点大小写敏感，按侧栏原样填写；
                // 已剔除 0 作品的 doujinshi/anime/Manhua/comic 等空分类）
                categoryParams: [
                    "", "action", "Adventure", "Fantasy", "romance", "comedy", "school-life",
                    "slice-of-life", "drama", "mystery", "Horror", "psychological", "supernatural", "sci-fi",
                    "mecha", "Sports", "historical", "Isekai", "Magic", "Harem", "Shounen",
                    "seinen", "Shoujo", "Josei", "Gender-Bender", "yuri", "shoujo-ai", "shounen-ai",
                    "ecchi", "adult", "Mature", "Smut", "one-shot", "martial-arts", "Tragedy",
                ],
            },
        ],
        enableRankingPage: false,
    }

    // 点题材后进入的列表页
    categoryComics = {
        load: async (category, param, options, page) => {
            let p = page || 1
            if (!param) return await this.loadList(this.latestUrl(p))
            return await this.loadList(this.genreUrl(param, p))
        },
        optionList: [],
    }

    search = {
        // 新站的服务端搜索已恢复：/list-manga?search=<kw>
        load: async (keyword, _, page) => {
            keyword = (keyword || "").trim()
            if (!keyword) return { comics: [], maxPage: 1 }
            return await this.loadList(this.searchUrl(keyword, page || 1))
        },
    }

    comic = {
        loadInfo: async (id) => {
            // id 形如 /manga/one-piece
            let path = id.startsWith("/") ? id : "/" + id
            let url = this.base + path
            let html = await this.fetchHtml(url)

            let titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)
            let title = this.strip(titleM ? titleM[1] : path)

            // 封面：详情页里是 <img class="img-fluid bottom-5" src="https://i0.wp.com/cdn.kumaraw.com/...">
            let coverM = html.match(/<img[^>]*class="[^"]*img-fluid bottom-5[^"]*"[^>]*src="([^"]+)"/)
                || html.match(/<img[^>]*src="([^"]*mangacover[^"]*)"/)
            let cover = coverM ? this.coverUrl(coverM[1]) : ""

            // 简介
            let descM = html.match(/<div[^>]*class="top-5 Content"[^>]*>([\s\S]*?)<\/div>/)
            let desc = descM ? this.textBlock(descM[1]) : ""

            // 题材标签（只取 /genres/ 链接；部分冷门 slug 页面上没有显示名，跳过）
            let tags = new Map()
            let cats = []
            let seenCat = new Set()
            let gRe = /href="https?:\/\/hachiraw\.net\/genres\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/g
            let gm
            while ((gm = gRe.exec(html)) !== null) {
                let cname = this.strip(gm[2])
                if (!cname || seenCat.has(cname)) continue
                seenCat.add(cname)
                cats.push(cname)
            }
            if (cats.length) tags.set("题材", cats)

            // 作者（"Updating" 表示站内未填，跳过）
            let authorM = html.match(/著者:\s*<\/span>([\s\S]*?)<\/li>/)
            if (authorM) {
                let author = this.strip(authorM[1])
                if (author && author.toLowerCase() !== "updating") tags.set("作者", [author])
            }

            // 杂志
            let magM = html.match(/雑誌:\s*<\/span>([\s\S]*?)<\/li>/)
            if (magM) {
                let mag = this.strip(magM[1])
                if (mag) tags.set("杂志", [mag])
            }

            // 章节列表：<a href="/manga/<slug>/chapter-<n>" ... class="list-group-item ChapterLink ...">
            //   <span style="font-weight:600"> 第1196話 </span> ... <span ...>18-10-2026</span>
            //   </a>
            let chItems = []
            let seen = new Set()
            let aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/g
            let am
            while ((am = aRe.exec(html)) !== null) {
                let attrs = am[1]
                if (attrs.indexOf("ChapterLink") < 0) continue
                let hrefM = attrs.match(/href="(\/manga\/[^"]+\/chapter-[^"]+)"/)
                if (!hrefM) continue
                let epPath = hrefM[1]
                if (seen.has(epPath)) continue
                seen.add(epPath)
                let inner = am[2]
                let labelM = inner.match(/<span[^>]*>([\s\S]*?)<\/span>/)
                let epTitle = this.strip(labelM ? labelM[1] : inner)
                chItems.push([epPath, epTitle || epPath])
            }
            // 详情页章节按新→旧排列；Venera 按插入顺序展示，反转成第 1 话在前
            chItems.reverse()
            let chapters = new Map()
            for (let item of chItems) chapters.set(item[0], item[1])
            let lastChapter = chItems.length ? chItems[chItems.length - 1][1] : ""

            return new ComicDetails({
                title: title,
                subtitle: lastChapter,
                cover: cover,
                description: desc,
                tags: tags,
                chapters: chapters,
                url: url,
            })
        },

        loadEp: async (comicId, epId) => {
            // epId 即章节页路径，形如 /manga/one-piece/chapter-1196
            let url = this.abs(epId)
            let html = await this.fetchHtml(url)
            let images = []
            let seen = new Set()

            let imgRe = /<img\b[^>]*>/g
            let m
            while ((m = imgRe.exec(html)) !== null) {
                let tag = m[0]
                // 真实地址在 data-original；只保留 /uploads/chapters/ 下的正片图，
                // 过滤站点 logo 和插在页中的广告图（https://hachiraw.net/01.png）
                let uM = tag.match(/data-original="([^"]+)"/) || tag.match(/\bsrc="([^"]+)"/)
                if (!uM) continue
                let u = this.decode(uM[1]).trim()
                if (u.indexOf("/uploads/chapters/") < 0) continue
                let full = this.abs(u)
                if (seen.has(full)) continue
                seen.add(full)
                images.push(full)
            }

            // 兜底：万一以后章节图换了目录，则只取 ImageGallery 区块，并排除 logo/广告
            if (images.length === 0) {
                let start = html.indexOf('class="ImageGallery"')
                if (start >= 0) {
                    let end = html.indexOf('class="container DesktopNav"', start)
                    let block = html.slice(start, end > start ? end : html.length)
                    let re2 = /<img\b[^>]*?(?:data-original|src)="([^"]+)"/g
                    while ((m = re2.exec(block)) !== null) {
                        let u = this.decode(m[1]).trim()
                        if (!u || u.indexOf("data:") === 0) continue
                        if (/hachiraw\.net\/(?:logo|01)\.png/i.test(u)) continue
                        if (u.indexOf("/themes/") >= 0) continue
                        let full = this.abs(u)
                        if (seen.has(full)) continue
                        seen.add(full)
                        images.push(full)
                    }
                }
            }
            return { images: images }
        },

        // 图片在 cdn.hachiraw.net，目前无防盗链，补上 Referer 更稳妥
        onImageLoad: (url, comicId, epId) => {
            return {
                headers: {
                    "Referer": this.base + "/",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                },
            }
        },

        onThumbnailLoad: (url) => {
            return {
                headers: {
                    "Referer": this.base + "/",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                },
            }
        },

        // 支持直接粘贴漫画详情页 / 章节页链接
        idMatch: "hachiraw\\.net\\/manga\\/[A-Za-z0-9-]+",

        link: {
            domains: ["hachiraw.net"],
            linkToId: (url) => {
                let m = String(url).match(/hachiraw\.net\/manga\/([A-Za-z0-9-]+)/)
                return m ? "/manga/" + m[1] : null
            },
        },
    }
}
