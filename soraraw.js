/**
 * Soraraw (https://soraraw.net/) 漫画源
 * 适配 Venera / VeneraX (io.github.kyosee.venera)
 *
 * 说明：
 * - 站点为 Next.js（Pages Router），列表 / 详情 / 章节数据都在页面
 *   <script id="__NEXT_DATA__"> 的 JSON 里（props.pageProps.data）。
 * - 路由：
 *   首页最新   / 、/page/<n>（全站按最近更新排序，48 部/页）
 *   新追加     /newest 、/newest/page/<n>
 *   排行榜     /trending（数据在 /top/last7Days.json）
 *   题材       /genre/<slug> 、/genre/<slug>/page/<n>
 *   搜索       站点搜索是纯前端：拉取 /mangas_1..18.json 后本地匹配，
 *              本源同样拉取这些分片并在本地匹配 标题 / 别名 / 作者（按热度排序）
 *   详情       /manga/<slug>
 *   章节       /manga/<slug>/<name>話（少数只有 title 的章节直接用 title）
 * - 站点在 Cloudflare 后面（403 + cf-mitigated: challenge），Venera 会自动弹
 *   WebView 过一次盾并保存 cf_clearance。镜像域名 soraraw.com / soraraw.site
 *   的链接也能识别。
 * - 阅读（站点自己的加密链路，已在本源里用纯 JS 复刻，不依赖 WebView）：
 *   1) 章节页 NEXT_DATA 给出 chapter.id / manga.id / uuid / updated_at / mode；
 *   2) GET /config.json，用站点同款 FNV-1a + xorshift 解出图片 API 主机；
 *   3) GET <apiHost>/<mangaId>/<chapterId>.json?t=<updated_at 毫秒> 得 {d}；
 *   4) d 做 base64url 解码后与 "/fuCkYou!!!" 循环异或，得到本话图片描述数组；
 *   5) 每页的 b 字段用 AES-256-CTR（key = chapter.uuid 的 32 字节，
 *      前 16 字节 IV、异或串 = "202508055d0db38bae2e86cc41649f90"）解出 token；
 *   6) token 里带着图片扩展名代码，拼出源站直链
 *      https://lh{chapterId % 4 + 1}.rawcontent.top/c<chapterId>/<页>_<图id>.<ext>
 *      （rawcontent.top 国内可直接访问；googleusercontent 那条线不再使用）。
 *   mode = spoiler 的是剧透/文字页，没有可读图片，会直接提示。
 * - 详情页章节列表里 jump = true 的是站内已失效的旧章节链接（点开 404），已过滤。
 */
class Soraraw extends ComicSource {
    name = "Soraraw"
    key = "soraraw"
    version = "1.0.0"
    minAppVersion = "1.6.0"
    // 源更新检测地址（指向源库中本文件的 raw 链接）
    url = "https://raw.githubusercontent.com/YUIRIKIiii/venera-sources/main/soraraw.js"

    base = "https://soraraw.net"
    coverBase = "https://i.mangaraw.lat"

    // 站点题材 slug -> 中文名（分类页与详情页标签共用）
    genreNames = {
        "fantajii": "奇幻", "akushon": "动作", "bouken": "冒险", "romansu": "恋爱",
        "komedi": "喜剧", "dorama": "剧情", "nichijou": "日常", "gakuenseikatsu": "校园",
        "rabu-kome": "恋爱喜剧", "haaremu": "后宫", "isekai": "异世界", "tensei": "转生",
        "mahou": "魔法", "esuefu": "科幻", "choujizen": "超自然", "misuterii": "悬疑",
        "horaa": "恐怖", "shinri": "心理", "rekishi": "历史", "supootsu": "运动",
        "gurume": "美食", "higeki": "悲剧", "fukushuu": "复仇", "i-nouryoku": "异能",
        "shounen": "少年", "seinen": "青年", "shoujo": "少女", "josei-manga": "女性向",
        "yuri": "百合", "bl": "BL", "ecchi": "色气", "seijuku": "成熟",
        "seijin": "成人", "doujin-shi": "同人", "furu-karaa": "全彩",
        // 详情页里可能出现的其它常见题材
        "nippon-manga": "日本漫画", "shougyou-shi": "商业志", "orijinaru": "原创",
        "komikaraizu": "漫改", "gendai": "现代", "gakuen": "学园", "josei": "女性",
        "shoujo-manga": "少女漫画", "shounen-manga": "少年漫画", "seinen-manga": "青年漫画",
        "akuyaku-reijou": "恶役千金",
    }

    get headers() {
        return {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.8,zh-CN;q=0.6",
            "Referer": this.base + "/",
        }
    }

    async fetchText(url) {
        let res = await Network.get(url, this.headers)
        if (res.status !== 200) {
            let tip = res.status === 403 ? "（可能被 Cloudflare 拦截，请重试或先过一次盾）" : ""
            throw `请求失败 ${res.status}${tip}: ${url}`
        }
        return res.body
    }

    async fetchNextData(url) {
        let html = await this.fetchText(url)
        let m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
        if (!m) throw `页面结构解析失败（未找到 __NEXT_DATA__）: ${url}`
        return JSON.parse(m[1])
    }

    async fetchPageData(url) {
        let nd = await this.fetchNextData(url)
        if (!nd || !nd.props || !nd.props.pageProps) return null
        return nd.props.pageProps.data
    }

    // 解码 HTML 实体（数字实体先解，&amp; 放最后避免二次解码）
    decode(s) {
        return (s || "")
            .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
            .replace(/&nbsp;/gi, " ")
            .replace(/&quot;/gi, '"')
            .replace(/&apos;/gi, "'")
            .replace(/&#0?39;/gi, "'")
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&amp;/gi, "&")
    }

    // 去标签 + 解码 + 压缩空白（单行文本）
    strip(s) {
        return this.decode((s || "").replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ")
            .trim()
    }

    // 多行文本：保留 <br> / </p> 的换行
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

    coverUrl(image) {
        if (!image) return ""
        let s = String(image).trim()
        if (s.indexOf("http") === 0) return s
        return this.coverBase + "/" + s.replace(/^\/+/, "")
    }

    // 日期只显示 YYYY-MM-DD
    shortDate(iso) {
        if (!iso) return ""
        let m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/)
        return m ? `${m[1]}-${m[2]}-${m[3]}` : ""
    }

    // 列表项 / 搜索项 / 排行榜项 -> Comic
    comicFromItem(item) {
        if (!item) return null
        let slug = item.slug || ""
        if (!slug) return null
        let title = item.name || slug
        let cover = this.coverUrl(item.image || item.img)
        let chLabel = ""
        if (item.c_name !== null && item.c_name !== undefined && String(item.c_name) !== "") {
            chLabel = String(item.c_name) + "話"
        } else if (item.c_title) {
            chLabel = String(item.c_title)
        }
        let sub = []
        if (chLabel) sub.push(chLabel)
        let date = this.shortDate(item.c_published_at || item.c_published || item.updated_at)
        if (date) sub.push(date)
        let tags = []
        if (item.is_adult === "yes") tags.push("18+")
        return new Comic({
            id: slug,
            title: title,
            cover: cover,
            subTitle: sub.join(" · "),
            tags: tags,
            description: "",
        })
    }

    parseComicList(list) {
        let comics = []
        let seen = new Set()
        if (!Array.isArray(list)) return comics
        for (let item of list) {
            let c = this.comicFromItem(item)
            if (!c || seen.has(c.id)) continue
            seen.add(c.id)
            comics.push(c)
        }
        return comics
    }

    // 列表接口统一返回 { comics, maxPage }
    buildListResult(data) {
        let comics = this.parseComicList(data && data.results)
        let maxPage = 1
        if (data && data.pagination && data.pagination.total_page) {
            maxPage = parseInt(data.pagination.total_page) || 1
        }
        return { comics: comics, maxPage: maxPage }
    }

    // ---------- 探索页 ----------
    explore = [
        {
            title: "Soraraw 最新",
            type: "multiPageComicList",
            load: async (page) => {
                let p = page || 1
                let url = p <= 1 ? `${this.base}/` : `${this.base}/page/${p}`
                return this.buildListResult(await this.fetchPageData(url))
            },
        },
        {
            title: "Soraraw 新追加",
            type: "multiPageComicList",
            load: async (page) => {
                let p = page || 1
                let url = p <= 1 ? `${this.base}/newest` : `${this.base}/newest/page/${p}`
                return this.buildListResult(await this.fetchPageData(url))
            },
        },
        {
            title: "Soraraw 热门",
            type: "multiPageComicList",
            load: async (page) => {
                let p = page || 1
                if (p > 1) return { comics: [], maxPage: 1 }
                let body = await this.fetchText(`${this.base}/top/last7Days.json`)
                let json = JSON.parse(body)
                let list = []
                if (json) {
                    if (Array.isArray(json.mangas)) list = list.concat(json.mangas)
                    if (Array.isArray(json.manga18s)) list = list.concat(json.manga18s)
                }
                return { comics: this.parseComicList(list), maxPage: 1 }
            },
        },
    ]

    // ---------- 分类页 ----------
    category = {
        title: "Soraraw 分类",
        parts: [
            {
                name: "题材",
                type: "fixed",
                categories: [
                    "全部", "奇幻", "动作", "冒险", "恋爱", "喜剧", "剧情",
                    "日常", "校园", "恋爱喜剧", "后宫", "异世界", "转生", "魔法",
                    "超自然", "悬疑", "恐怖", "心理", "历史", "运动", "美食",
                    "悲剧", "复仇", "异能", "少年", "青年", "少女", "女性向",
                    "百合", "BL", "色气", "成熟", "成人", "同人", "全彩",
                ],
                itemType: "category",
                // 对应 /genre/<slug>/（取自站点 /genres.json，全部实测有内容；
                // 站点自己的 gakuenseikatsu / esuefu / josei-manga 路由是 404，
                // 这里换成能打开的 gakuen / josei，科幻分类暂缺）
                categoryParams: [
                    "", "fantajii", "akushon", "bouken", "romansu", "komedi", "dorama",
                    "nichijou", "gakuen", "rabu-kome", "haaremu", "isekai", "tensei", "mahou",
                    "choujizen", "misuterii", "horaa", "shinri", "rekishi", "supootsu", "gurume",
                    "higeki", "fukushuu", "i-nouryoku", "shounen", "seinen", "shoujo", "josei",
                    "yuri", "bl", "ecchi", "seijuku", "seijin", "doujin-shi", "furu-karaa",
                ],
            },
        ],
        enableRankingPage: false,
    }

    // 点题材后进入的列表页
    categoryComics = {
        load: async (category, param, options, page) => {
            let p = page || 1
            if (!param) {
                let url = p <= 1 ? `${this.base}/` : `${this.base}/page/${p}`
                return this.buildListResult(await this.fetchPageData(url))
            }
            let slug = encodeURIComponent(param)
            let url = p <= 1 ? `${this.base}/genre/${slug}` : `${this.base}/genre/${slug}/page/${p}`
            return this.buildListResult(await this.fetchPageData(url))
        },
        optionList: [],
    }

    // ---------- 搜索 ----------
    // 站点搜索纯前端：拉 /mangas_1..18.json（每片 2000 条）后用 Fuse 在
    // name / alt_names / author 上匹配；这里用同样的分片，本地做子串匹配，
    // 结果按 views 降序（与站点搜索结果顺序一致），命中缓存后翻页不再重复拉取。
    _searchCache = { kw: "", comics: null }

    async fetchMangaDatasetPage(p) {
        try {
            let res = await Network.get(`${this.base}/mangas_${p}.json`, this.headers)
            if (res.status === 404) return null
            if (res.status !== 200) return []
            let json = JSON.parse(res.body)
            return (json && Array.isArray(json.list)) ? json.list : []
        } catch (e) {
            return []
        }
    }

    async searchAll(keyword) {
        let kw = String(keyword).toLowerCase()
        let matches = []
        let seen = new Set()
        let nextPage = 1
        let stop = false
        while (!stop && nextPage <= 60) {
            let batch = []
            for (let i = 0; i < 4; i++) batch.push(nextPage + i)
            let results = await Promise.all(batch.map(p => this.fetchMangaDatasetPage(p)))
            for (let i = 0; i < results.length; i++) {
                let list = results[i]
                if (list === null) {
                    stop = true
                    break
                }
                for (let it of list) {
                    if (!it || !it.slug) continue
                    let name = String(it.name || "").toLowerCase()
                    let alt = String(it.alt_names || "").toLowerCase()
                    let author = String(it.author || "").toLowerCase()
                    if (name.indexOf(kw) < 0 && alt.indexOf(kw) < 0 && author.indexOf(kw) < 0) continue
                    if (seen.has(it.slug)) continue
                    seen.add(it.slug)
                    matches.push(it)
                }
            }
            nextPage += 4
        }
        matches.sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0))
        let comics = []
        for (let it of matches) {
            let c = this.comicFromItem(it)
            if (c) comics.push(c)
        }
        return comics
    }

    search = {
        // 本地匹配：标题 / 别名 / 作者，不含模糊纠错；缓存最近一次关键词，翻页不重复拉数据
        load: async (keyword, _, page) => {
            keyword = (keyword || "").trim()
            if (!keyword) return { comics: [], maxPage: 1 }
            let kw = keyword.toLowerCase()
            let comics = null
            if (this._searchCache && this._searchCache.kw === kw) {
                comics = this._searchCache.comics
            } else {
                comics = await this.searchAll(keyword)
                this._searchCache = { kw: kw, comics: comics }
            }
            let per = 30
            let p = page || 1
            if (!comics || comics.length === 0) return { comics: [], maxPage: 1 }
            let maxPage = Math.max(1, Math.ceil(comics.length / per))
            return { comics: comics.slice((p - 1) * per, p * per), maxPage: maxPage }
        },
    }

    // 从 manga.content（Editor.js JSON）或 manga.description 里提取简介
    extractDescription(manga) {
        let text = ""
        let content = manga.content
        if (content) {
            try {
                let obj = typeof content === "string" ? JSON.parse(content) : content
                let parts = []
                let blocks = (obj && obj.blocks) || []
                for (let b of blocks) {
                    let d = (b && b.data) || {}
                    if (b.type === "list" && Array.isArray(d.items)) {
                        for (let it of d.items) {
                            let s = this.strip(it)
                            if (s) parts.push(s)
                        }
                    } else if (d.text) {
                        let s = this.strip(d.text)
                        if (s) parts.push(s)
                    }
                }
                text = parts.join("\n")
            } catch (e) {
                text = ""
            }
        }
        if (!text && manga.description) {
            text = this.textBlock(String(manga.description))
        }
        return text
    }

    // ---------- 详情与阅读 ----------
    comic = {
        loadInfo: async (id) => {
            let slug = String(id)
            let url = `${this.base}/manga/${encodeURIComponent(slug)}`
            let data = await this.fetchPageData(url)
            if (!data || !data.manga) throw `漫画不存在: ${slug}`
            let m = data.manga
            let title = m.name || slug
            let cover = this.coverUrl(m.image)

            let desc = this.extractDescription(m)

            // 标签
            let tags = new Map()
            let cats = []
            for (let g of (m.genres || [])) {
                if (!g) continue
                let name = this.genreNames[g.slug] || g.name
                if (name && cats.indexOf(name) < 0) cats.push(name)
            }
            if (cats.length) tags.set("题材", cats)
            if (m.author) {
                let author = this.strip(String(m.author))
                if (author) tags.set("作者", [author])
            }
            let status = ""
            if (m.type === "complete") status = "已完结"
            else if (m.type === "incomplete") status = "连载中"
            if (status) tags.set("状态", [status])
            if (m.is_adult === "yes") tags.set("分级", ["18+"])

            // 章节：过滤站内已失效的 jump 章节，按 order 升序（第 1 话在前）
            let chapters = new Map()
            let list = (m.chapters || []).filter(c => c && !c.jump)
            list.sort((a, b) => {
                let oa = parseFloat(a.order), ob = parseFloat(b.order)
                if (!isNaN(oa) && !isNaN(ob) && oa !== ob) return oa - ob
                return (Number(a.id) || 0) - (Number(b.id) || 0)
            })
            let latest = ""
            let latestOrder = -Infinity
            for (let c of list) {
                let suffix = ""
                let label = ""
                if (c.name !== null && c.name !== undefined && String(c.name) !== "") {
                    suffix = String(c.name) + "話"
                    label = suffix
                } else if (c.title) {
                    suffix = String(c.title)
                    label = String(c.title)
                } else {
                    continue
                }
                // key 里带章节 id 防止重名；loadEp 会取 "|" 后面的 URL 段
                let key = (c.id !== undefined && c.id !== null ? String(c.id) : "") + "|" + suffix
                if (chapters.has(key)) continue
                chapters.set(key, label)
                let ord = parseFloat(c.order)
                if (!isNaN(ord) && ord > latestOrder && label.indexOf("ネタバレ") < 0) {
                    latestOrder = ord
                    latest = label
                }
            }

            // 相关推荐
            let recommend = []
            for (let r of (data.related || [])) {
                let rc = this.comicFromItem(r)
                if (rc) recommend.push(rc)
            }

            return new ComicDetails({
                title: title,
                subtitle: latest,
                cover: cover,
                description: desc,
                tags: tags,
                chapters: chapters,
                url: url,
                recommend: recommend,
            })
        },

        loadEp: async (comicId, epId) => {
            let raw = String(epId)
            let idx = raw.indexOf("|")
            let suffix = idx >= 0 ? raw.slice(idx + 1) : raw
            let url = `${this.base}/manga/${encodeURIComponent(String(comicId))}/${encodeURIComponent(suffix)}`
            let data = await this.fetchPageData(url)
            let ch = data && data.chapter
            if (!ch) throw `章节不存在或已下架: ${suffix}`
            if (ch.mode === "spoiler") throw "该话为剧透/文字页，没有可读图片"

            let mangaId = ch.manga_id || (ch.manga && ch.manga.id)
            let chapterId = ch.id
            if (!mangaId || !chapterId) throw "章节信息不完整"

            let updatedMs = Date.parse(ch.updated_at)
            if (isNaN(updatedMs)) updatedMs = Date.now()

            // 1) 取图片描述（站点自己的接口，直接 hosted JSON）
            let apiBase = await this.getApiBase()
            let apiUrl = `${apiBase}/${mangaId}/${chapterId}.json?t=${updatedMs}`
            let res = await Network.get(apiUrl, this.headers)
            if (res.status !== 200) throw `获取章节图片信息失败 ${res.status}`
            let payload = JSON.parse(res.body)
            if (!payload || !payload.d) throw "章节图片信息为空"

            // 2) 解密出图片描述数组，按 order 升序
            let imgs = this.decryptPayload(payload.d)
            if (!Array.isArray(imgs) || imgs.length === 0) throw "本章节没有图片"
            imgs = imgs.slice().sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))

            // 3) 逐页解出 token，拼 rawcontent.top 源站直链
            let host = this.mirrorHost(chapterId)
            let xorKey = "202508055d0db38bae2e86cc41649f90"
            let images = []
            for (let i = 0; i < imgs.length; i++) {
                let img = imgs[i]
                if (!img) continue
                let order = Number(img.order) || (i + 1)
                let pageNo = ("000" + order).slice(-3)
                if (img.b) {
                    let token = this.decryptImageToken(img.b, ch.uuid, xorKey)
                    if (!token) continue
                    let ext = this.tokenExt(token, img.id) || (ch.mode === "image" ? "webp" : "jpg")
                    images.push(`https://${host}/c${chapterId}/${pageNo}_${img.id}.${ext}`)
                } else if (img.t && ch._t) {
                    // 备用：serverT（p16 ibyteimg），部分章节没有 b 时使用
                    let token = this.decryptImageToken(img.t, ch.uuid, xorKey)
                    if (!token) continue
                    images.push(String(ch._t).replace(/\/+$/, "") + "/" + String(token).replace(/^\/+/, ""))
                }
            }
            if (images.length === 0) throw "本章节没有可用图片"
            return { images: images }
        },

        // 图片在 lhN.rawcontent.top，无防盗链，补 Referer 更稳妥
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

        // 支持直接粘贴详情页 / 章节页链接（soraraw.net / .com / .site 的 /manga/ 或 /works/ 链接）
        idMatch: "soraraw\\.(?:net|com|site)\\/(?:manga|works)\\/[^\\s?#]+",

        link: {
            domains: ["soraraw.net", "soraraw.com", "soraraw.site"],
            linkToId: (url) => {
                let m = String(url).match(/soraraw\.(?:net|com|site)\/(?:manga|works)\/([^/?#]+)/i)
                if (!m) return null
                try {
                    return decodeURIComponent(m[1])
                } catch (e) {
                    return m[1]
                }
            },
        },
    }

    // ==================== 解密相关（站点图片保护链路） ====================

    // 图片 API 主机缓存
    _apiBase = ""

    async getApiBase() {
        if (this._apiBase) return this._apiBase
        try {
            let res = await Network.get(this.base + "/config.json", this.headers)
            if (res.status === 200) {
                let cfg = JSON.parse(res.body)
                let host = ""
                if (cfg && cfg.d) {
                    host = this.decryptDomain(String(cfg.d), "202508055d0db38bae2e86cc41649f90")
                }
                if (!host || host.indexOf("http") !== 0) {
                    host = (cfg && cfg.apiImage) || ""
                }
                host = String(host).replace(/\/+$/, "")
                if (host.indexOf("http") === 0) {
                    this._apiBase = host
                    return host
                }
            }
        } catch (e) {}
        return "https://api.googleusercontent.top"
    }

    // 源站镜像分片：lh{chapterId % 4 + 1}.rawcontent.top（少量大 id 用 rawusercontent.top）
    mirrorHost(chapterId) {
        let id = Number(chapterId) || 0
        let n = (id % 4) + 1
        let domain = id < 0x2625a00 ? "rawcontent.top" : "rawusercontent.top"
        return "lh" + n + "." + domain
    }

    fnv1a(str) {
        let h = 2166136261 >>> 0
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i)
            h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0
        }
        return h >>> 0
    }

    // 站点 config.d 的域名解密：前 8 字符做盐，后面 base64 与 FNV+xorshift 流异或
    decryptDomain(e, key) {
        try {
            if (!e) return ""
            let n = e.substr(0, 8)
            let i = e.substr(8)
            let r = this.fnv1a(key + n)
            let bytes = this.b64ToBytes(i)
            let out = ""
            for (let k = 0; k < bytes.length; k++) {
                r = (r ^ (r << 13)) >>> 0
                r = (r ^ (r >>> 17)) >>> 0
                r = (r ^ (r << 5)) >>> 0
                out += String.fromCharCode(bytes[k] ^ (r & 255))
            }
            return out
        } catch (err) {
            return ""
        }
    }

    // base64 / base64url -> 字节数组
    b64ToBytes(s) {
        let chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
        let clean = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "")
        let out = []
        let buf = 0
        let bits = 0
        for (let i = 0; i < clean.length; i++) {
            let v = chars.indexOf(clean.charAt(i))
            if (v < 0) continue
            buf = (buf << 6) | v
            bits += 6
            if (bits >= 8) {
                bits -= 8
                out.push((buf >> bits) & 255)
            }
        }
        return out
    }

    utf8Decode(bytes) {
        let s = ""
        let i = 0
        let n = bytes.length
        while (i < n) {
            let c = bytes[i]
            if (c < 0x80) {
                s += String.fromCharCode(c)
                i += 1
            } else if (c >= 0xC0 && c < 0xE0) {
                s += String.fromCharCode(((c & 0x1F) << 6) | (bytes[i + 1] & 0x3F))
                i += 2
            } else if (c >= 0xE0 && c < 0xF0) {
                s += String.fromCharCode(((c & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) | (bytes[i + 2] & 0x3F))
                i += 3
            } else {
                let cp = (((c & 0x07) << 18) | ((bytes[i + 1] & 0x3F) << 12) | ((bytes[i + 2] & 0x3F) << 6) | (bytes[i + 3] & 0x3F)) - 0x10000
                s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF))
                i += 4
            }
        }
        return s
    }

    hexToBytes(hex) {
        let out = []
        let h = String(hex || "")
        for (let i = 0; i + 1 < h.length; i += 2) {
            out.push(parseInt(h.substr(i, 2), 16))
        }
        return out
    }

    // 章节图片列表 payload：base64url 后与 "/fuCkYou!!!" 循环异或，再 JSON.parse
    decryptPayload(d) {
        let bytes = this.b64ToBytes(d)
        let key = "/fuCkYou!!!"
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = bytes[i] ^ key.charCodeAt(i % key.length)
        }
        let text = this.utf8Decode(bytes).replace(/^\uFEFF/, "").replace(/\u0000/g, "").trim()
        return JSON.parse(text)
    }

    // 每页 token 的解密：AES-256-CTR(key=uuid, iv/掩码=公共串) -> base64url token 字符串
    decryptImageToken(b64, uuidHex, xorKey) {
        try {
            let key = this.hexToBytes(uuidHex)
            if (key.length !== 32) return ""
            let data = this.b64ToBytes(b64)
            if (data.length <= 16) return ""
            let buf = new Array(data.length)
            let xkLen = xorKey.length
            for (let i = 0; i < data.length; i++) {
                buf[i] = data[i] ^ (xorKey.charCodeAt(i % xkLen) & 255)
            }
            let iv = buf.slice(0, 16)
            let ct = buf.slice(16)
            let plain = this.aesCtr(key, iv, ct)
            let s = this.utf8Decode(plain).trim()
            if (s.charAt(0) === '"') {
                try {
                    s = JSON.parse(s)
                } catch (e) {
                    s = s.replace(/^"|"$/g, "")
                }
            }
            return s
        } catch (e) {
            return ""
        }
    }

    // token（base64url）解码后形如 ...<图片id><扩展名代码><签名>，取扩展名代码
    tokenExt(token, imageId) {
        try {
            let bytes = this.b64ToBytes(token)
            let idStr = String(imageId)
            if (!idStr) return ""
            let map = { w: "webp", j: "jpg", e: "jpeg", p: "png", a: "avif" }
            for (let i = 0; i + idStr.length < bytes.length; i++) {
                let ok = true
                for (let j = 0; j < idStr.length; j++) {
                    if (bytes[i + j] !== idStr.charCodeAt(j)) {
                        ok = false
                        break
                    }
                }
                if (ok) {
                    let code = String.fromCharCode(bytes[i + idStr.length]).toLowerCase()
                    return map[code] || ""
                }
            }
        } catch (e) {}
        return ""
    }

    // ---------- AES-256 纯 JS 实现（CTR 模式用） ----------
    aesSbox = [
        0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
        0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
        0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
        0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
        0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
        0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
        0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
        0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
        0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
        0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
        0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
        0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
        0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
        0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
        0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
        0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
    ]

    xtime(a) {
        return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff
    }

    aesExpandKey(key) {
        let w = new Array(240)
        let sbox = this.aesSbox
        let rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40]
        for (let i = 0; i < 32; i++) w[i] = key[i] & 0xff
        for (let i = 8; i < 60; i++) {
            let t0 = w[(i - 1) * 4]
            let t1 = w[(i - 1) * 4 + 1]
            let t2 = w[(i - 1) * 4 + 2]
            let t3 = w[(i - 1) * 4 + 3]
            if (i % 8 === 0) {
                let tmp = t0
                t0 = sbox[t1] ^ rcon[i / 8 - 1]
                t1 = sbox[t2]
                t2 = sbox[t3]
                t3 = sbox[tmp]
            } else if (i % 8 === 4) {
                t0 = sbox[t0]
                t1 = sbox[t1]
                t2 = sbox[t2]
                t3 = sbox[t3]
            }
            w[i * 4] = w[(i - 8) * 4] ^ t0
            w[i * 4 + 1] = w[(i - 8) * 4 + 1] ^ t1
            w[i * 4 + 2] = w[(i - 8) * 4 + 2] ^ t2
            w[i * 4 + 3] = w[(i - 8) * 4 + 3] ^ t3
        }
        return w
    }

    aesEncryptBlock(input, rk) {
        let s = new Array(16)
        let sbox = this.aesSbox
        for (let i = 0; i < 16; i++) s[i] = input[i] ^ rk[i]
        let t
        for (let round = 1; round < 14; round++) {
            for (let i = 0; i < 16; i++) s[i] = sbox[s[i]]
            // ShiftRows（列主序 state[r + 4c]）
            t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t
            t = s[2]; s[2] = s[10]; s[10] = t
            t = s[6]; s[6] = s[14]; s[14] = t
            t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t
            // MixColumns
            for (let c = 0; c < 4; c++) {
                let i = c * 4
                let a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3]
                s[i] = this.xtime(a0) ^ (this.xtime(a1) ^ a1) ^ a2 ^ a3
                s[i + 1] = a0 ^ this.xtime(a1) ^ (this.xtime(a2) ^ a2) ^ a3
                s[i + 2] = a0 ^ a1 ^ this.xtime(a2) ^ (this.xtime(a3) ^ a3)
                s[i + 3] = (this.xtime(a0) ^ a0) ^ a1 ^ a2 ^ this.xtime(a3)
            }
            let off = round * 16
            for (let i = 0; i < 16; i++) s[i] = s[i] ^ rk[off + i]
        }
        // 最终轮（无 MixColumns）
        for (let i = 0; i < 16; i++) s[i] = sbox[s[i]]
        t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t
        t = s[2]; s[2] = s[10]; s[10] = t
        t = s[6]; s[6] = s[14]; s[14] = t
        t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t
        let off = 14 * 16
        for (let i = 0; i < 16; i++) s[i] = s[i] ^ rk[off + i]
        return s
    }

    // AES-256-CTR：key 32 字节，iv 16 字节，ct 密文，返回明文字节数组
    aesCtr(key, iv, ct) {
        let rk = this.aesExpandKey(key)
        let counter = iv.slice()
        let out = []
        for (let off = 0; off < ct.length; off += 16) {
            let ks = this.aesEncryptBlock(counter, rk)
            for (let j = 0; j < 16 && off + j < ct.length; j++) {
                out.push(ct[off + j] ^ ks[j])
            }
            for (let j = 15; j >= 0; j--) {
                counter[j] = (counter[j] + 1) & 0xff
                if (counter[j] !== 0) break
            }
        }
        return out
    }
}
