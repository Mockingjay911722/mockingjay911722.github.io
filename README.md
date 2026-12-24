# mockingjay911722.github.io

Siquan Chen 陈思全 的个人主页：学术（Research / CV / Publications / Contact）+ 旅行（互动地图 / 游记）。
用 **Jekyll** 搭建，GitHub Pages 会自动构建，推送到 `main` 一两分钟后上线。

## 目录结构

```
.
├── index.html              首页
├── _pages/                 其他页面：research / cv / publications / contact / travel / blog / 404
├── _posts/                 游记文章（Markdown）
├── _data/places.yml        旅行地图的全部数据（一条 = 一个标记）
├── _config.yml             网站设置：邮箱、ORCID、ADS、CV PDF 路径
├── _layouts/ _includes/    页面模板（一般不用动）
├── assets/
│   ├── css/main.scss       全部样式（含深色模式），构建时自动压缩
│   ├── js/                 主题/语言切换、地图逻辑
│   ├── img/travel/         旅行照片
│   └── vendor/leaflet/     地图库（放在本地，不依赖外部 CDN）
├── files/                  CV PDF 等下载文件
└── .github/                自动检查（每次推送/PR 构建并查死链）
```

## 常见操作

### 1. 添加一个地图地点
1. **推荐用自带脚本一键处理**（自动压缩到 1600 px、生成 640 px 缩略图、**彻底清除 GPS / EXIF 隐私信息**，并输出 `places.yml` 片段；从 Google Photos 或 Apple Photos 导出照片后直接跑即可）：
   ```bash
   python3 scripts/prepare-photo.py ~/Downloads/IMG_1234.jpg \
     --slug iceland --name "Reykjavík" --name-zh "雷克雅未克" --date 2027-08
   ```
   也可以手动把照片放进 `assets/img/travel/` 与 `assets/img/travel/thumb/`，注意提交前务必清除 EXIF（CI 会自动拦截带 EXIF 信息的图片）。
2. 打开 `_data/places.yml`，在末尾复制一条，修改：
   ```yaml
   - name: Reykjavík
     name_zh: 雷克雅未克
     lat: 64.1466          # Google 地图里右键地点 → 第一行就是坐标（建议只保留两位小数到城市级）
     lng: -21.9426
     date: 2027-08
     category: trip        # home = 住过（蓝色）；trip = 旅行（橙色）
     photo: /assets/img/travel/iceland.jpg
     credit: Photo by Siquan
     tags: ["Summer", "Glacier"]        # 可选：弹窗与灯箱里的亮点标签
     tags_zh: ["盛夏", "冰川"]
     note: One sentence in English.
     note_zh: 一句中文游记。
     post: /blog/2027/08/iceland/       # 可选：链接到一篇游记
     gallery:                           # 可选：同城多图/短视频画廊（在灯箱底部横条切换）
       - photo: /assets/img/travel/iceland-2.jpg
         caption: "Evening light"
         caption_zh: "傍晚的光线"
       - video: /assets/video/iceland-clip.mp4   # 或 YouTube 链接
         poster: /assets/img/travel/iceland-clip-poster.jpg
   ```
3. **短氛围视频（5–12 秒、建议 < 5 MB）**：用自带脚本压缩并**彻底清除 GPS / 相机元数据**（需要本机装 `ffmpeg`）：
   ```bash
   python3 scripts/prepare-video.py ~/Downloads/kyoto_walk.mov --slug kyoto-dawn --duration 10
   ```
   - 完整长视频（> 25 MB 或带配乐 Vlog）建议上传至 YouTube（可设为 Unlisted），把链接填到 `video:` 或 `gallery:`，自动以 `youtube-nocookie.com` 隐私模式嵌入。
4. 示例条目（`sample: true` 的镰仓，以及用 Wikimedia 图片的地点）可以随时删除或换成自己的照片。

YAML 注意：缩进用空格；文字里有英文冒号 `:` 时整段加引号。

### 2. 写一篇游记（中英双语，支持静音循环微电影头图）
在 `_posts/` 新建 `2027-08-15-iceland.md`（文件名：`日期-英文短标题.md`，短标题会成为网址）。
不带后缀的字段写英文，带 `_zh` 的写中文；右上角「中 / EN」按钮会在两种语言间切换：
```markdown
---
layout: post
title: Ten days around Iceland
title_zh: 冰岛环岛十天
location: Iceland
location_zh: 冰岛
lang: zh                 # 原文是用哪种语言写的（zh 或 en）
excerpt: One-line English summary for the journal list.
excerpt_zh: 列表里显示的一句话中文简介。
cover: /assets/img/travel/iceland-1.jpg
cover_video: /assets/video/iceland-dawn.mp4  # 可选：5-12秒静音循环短片（自动带播放/暂停按钮与减少动效回退）
cover_credit: Photo by Siquan
cover_credit_zh: 摄影：Siquan
---

<div class="en" markdown="1">

English text in Markdown. Photos:

![Waterfall](/assets/img/travel/iceland-2.jpg)

</div>
<div class="zh" markdown="1">

中文正文用 Markdown 写。插图：

![瀑布](/assets/img/travel/iceland-2.jpg)

</div>
```
`<div ...>` 前后要各留一个空行。可选的 `guide:` 攻略卡片里，每个字段也都可以加 `_zh` 版本（`kicker_zh`、`title_zh`、`season_zh`、`route_zh`、`label_zh`、`text_zh`、`table_headers_zh`、`table_rows_zh`），参考现有游记。
网址就是 `/blog/2027/08/iceland/`，可以填到地图地点的 `post` 字段里。

### 3. 更新学术信息
- **邮箱 / ORCID / ADS**：改 `_config.yml` 里 `author:` 下面的字段，留空的会显示 “coming soon”。
- **CV PDF**：把文件放到 `files/Siquan_Chen_CV.pdf`，CV 页的下载按钮会自动变成可点击。
- **论文 / 报告**：`publications.md` 里有注释掉的模板，复制一行改即可。
- **研究页**：`research.md`，中英文各一段（`<div class="en">` / `<div class="zh">`）。

### 访问量统计（GoatCounter）
网站内置了 [GoatCounter](https://www.goatcounter.com) 访问统计：免费、无 Cookie、不收集个人信息，不需要弹 Cookie 提示。
1. 在 <https://www.goatcounter.com/signup> 注册，**Code** 填一个短名字（例如 `siquan`，后台地址就是 `siquan.goatcounter.com`）。
2. 登录后台 → **Settings** → 勾选 **Allow adding visitor counts on your website**（否则页脚数字不显示）→ Save。
3. 把 `_config.yml` 里的 `goatcounter: ""` 改成你的 Code，例如 `goatcounter: "siquan"`，推送即可。

生效后：每个页面自动计一次访问；页脚显示「访问量 总数 · 本页 次数 · 统计详情」；点「统计详情」或直接打开 `你的code.goatcounter.com` 看每天访问量、来源、国家、设备等。
本地预览（localhost）和带 `#no-count` 的网址不计数；想排除自己的访问，在后台 Settings 里把自己的 IP 加进 *Ignore IPs*。留空 `goatcounter` 即可完全关闭统计。

### 4. 自动检查
每次推送或开 PR，GitHub Actions 会自动：
- 校验 `places.yml` 坐标、URL 协议安全与本地照片/视频存在性；
- 扫描 `assets/img/` 拦截任何未清除 EXIF/GPS 元数据的照片及敏感文件；
- 以生产模式构建 Jekyll，并验证每个 HTML 页面都带有 CSP / Referrer 且无内联脚本；
- 检查全部站内链接与图片（htmlproofer）。

### 5. 中英文切换的写法
右上角“中 / EN”按钮切换。页面里任何地方都可以写：
```html
<span class="en">English text</span><span class="zh">中文</span>
```
没有写双语的内容（如 CV）两种语言下都会显示。

## 速度与安全（已经做了什么，以后注意什么）
- **照片与隐私**：使用 `scripts/prepare-photo.py` 压缩到长边 1600 px 以内并自动清除 EXIF/GPS；CI 会自动阻止带 EXIF 的图片进入仓库。
- **视频**：大于 25 MB 的视频放 YouTube（以 `youtube-nocookie.com` 隐私增强模式 + iframe `sandbox` 嵌入），不要放进仓库。
- **内容安全策略（CSP）**：`_includes/head.html` 限制仅运行本站脚本（无外部 JS CDN、无内联脚本、`form-action 'none'`、`worker-src 'none'`，生产环境自动启用 `upgrade-insecure-requests`）。图片仅允许本站、Esri/OSM 地图瓦片、Wikimedia 与 YouTube 封面；开启访问统计后会自动只额外放行你自己的 `xxx.goatcounter.com`。
- **安全联系文件**：`/.well-known/security.txt` 符合 RFC 9116 规范。
- **邮箱防爬虫**：联系页的邮箱以 “name [at] domain” 写在网页源码里，浏览器打开后才变成可点击的链接。
- **账号安全**（需要你自己在 GitHub 设置）：开启两步验证（Settings → Password and authentication）；仓库 Settings → Pages 已开启 “Enforce HTTPS”。

## 本地预览（可选）
```bash
bundle install
bundle exec jekyll serve      # 打开 http://localhost:4000
bundle exec htmlproofer _site --disable-external   # 检查链接（可选）
```
不想装 Ruby 的话，直接改完推到 GitHub 也行。

## 图片与地图来源
示例图片来自 Wikimedia Commons，作者和许可证写在 `_data/places.yml` 和文章的 `cover_credit` 里（CC BY / CC BY-SA 要求署名，换掉之前请保留）。其余照片均由本人拍摄。
地图底图：Esri Light/Dark Gray Canvas、World Topographic、World Imagery（© Esri, HERE, Garmin, © OpenStreetMap contributors）及 © OpenStreetMap contributors。

## 许可
© 2025-2026 Siquan Chen 陈思全，保留所有权利。欢迎浏览，但未经同意，请勿使用、修改或分发本站的文字、照片、代码和互动页面。第三方内容（Leaflet、Tailwind CSS、Wikimedia 图片、地图等）仍按各自的许可，详见 [LICENSE](LICENSE)。
