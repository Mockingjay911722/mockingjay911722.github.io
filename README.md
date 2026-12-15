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
1. 照片放进 `assets/img/travel/`，比如 `iceland-1.jpg`。**建议先压缩到长边 1600 px 以内**（iPhone 原图 3–5 MB，太大）。
   - macOS 自带命令：`sips -Z 1600 IMG_1234.jpeg --out assets/img/travel/iceland-1.jpg`
   - 地图弹窗会优先用 `assets/img/travel/thumb/` 里的同名小图（长边 640 px，更快）；没有小图就自动用原图。生成小图：`sips -Z 640 iceland-1.jpg --out assets/img/travel/thumb/iceland-1.jpg`
   - ⚠️ iPhone 照片带 GPS 坐标等 EXIF 信息。上面的 `sips` 不会去掉它；如果介意，用“预览”→ 导出时取消“位置信息”，或 `exiftool -all= 文件.jpg`。
2. 打开 `_data/places.yml`，在末尾复制一条，修改：
   ```yaml
   - name: Reykjavík
     name_zh: 雷克雅未克
     lat: 64.1466          # Google 地图里右键地点 → 第一行就是坐标
     lng: -21.9426
     date: 2027-08
     category: trip        # home = 住过（蓝色）；trip = 旅行（橙色）
     photo: /assets/img/travel/iceland-1.jpg
     credit: Photo by Siquan
     note: One sentence in English.
     note_zh: 一句中文游记。
     post: /blog/2027/08/iceland/   # 可选：链接到一篇游记
   ```
3. 视频：把 `photo` 换成 `video`，可以写
   - YouTube 链接：`video: https://www.youtube.com/watch?v=XXXXXXXXXXX`
   - 自己的小视频（< 25 MB 最好）：`video: /assets/video/iceland.mp4`
4. 示例条目（`sample: true` 的镰仓，以及用 Wikimedia 图片的地点）可以随时删除或换成自己的照片。

YAML 注意：缩进用空格；文字里有英文冒号 `:` 时整段加引号。

### 2. 写一篇游记
在 `_posts/` 新建 `2027-08-15-iceland.md`（文件名：`日期-英文短标题.md`，短标题会成为网址）：
```markdown
---
layout: post
title: 冰岛环岛十天
location: Iceland
lang: zh                 # zh 或 en，列表里会标注“中文”
cover: /assets/img/travel/iceland-1.jpg
cover_credit: 摄影：Siquan
---

正文用 Markdown 写。插图：

![瀑布](/assets/img/travel/iceland-2.jpg)
```
网址就是 `/blog/2027/08/iceland/`，可以填到地图地点的 `post` 字段里。

### 3. 更新学术信息
- **邮箱 / ORCID / ADS**：改 `_config.yml` 里 `author:` 下面的字段，留空的会显示 “coming soon”。
- **CV PDF**：把文件放到 `files/Siquan_Chen_CV.pdf`，CV 页的下载按钮会自动变成可点击。
- **论文 / 报告**：`publications.md` 里有注释掉的模板，复制一行改即可。
- **研究页**：`research.md`，中英文各一段（`<div class="en">` / `<div class="zh">`）。

### 4. 自动检查
每次推送或开 PR，GitHub Actions 会自动：构建网站、检查 `places.yml` 里写的本地照片/视频是否存在、检查站内链接和图片。PR 页面出现红色 ❌ 就点进去看是哪一行出错（常见是照片文件名拼错或大小写不一致）。

### 5. 中英文切换的写法
右上角“中 / EN”按钮切换。页面里任何地方都可以写：
```html
<span class="en">English text</span><span class="zh">中文</span>
```
没有写双语的内容（如 CV）两种语言下都会显示。

## 速度与安全（已经做了什么，以后注意什么）
- **照片**：上传前压缩到长边 1600 px 以内、单张 < 500 KB，这是对速度影响最大的一项。自己的照片放在仓库里比外链加载更快。
- **视频**：大于 25 MB 的视频放 YouTube（会以隐私增强模式嵌入），不要放进仓库。
- **内容安全策略（CSP）**：`_includes/head.html` 里限制了网页只能运行本站的脚本，图片/视频只能来自本站、Wikimedia、地图服务和 YouTube。如果以后要嵌入别的网站的内容（如 Bilibili），要把它的域名加进去，否则会显示不出来。
- **邮箱防爬虫**：联系页的邮箱以 “name [at] domain” 写在网页源码里，浏览器打开后才变成可点击的链接。
- **账号安全**（需要你自己在 GitHub 设置）：开启两步验证（Settings → Password and authentication）；网站仓库 Settings → Pages 里勾选 “Enforce HTTPS”。

## 本地预览（可选）
```bash
bundle install
bundle exec jekyll serve      # 打开 http://localhost:4000
bundle exec htmlproofer _site --disable-external   # 检查链接（可选）
```
不想装 Ruby 的话，直接改完推到 GitHub 也行。

## 图片来源
示例图片来自 Wikimedia Commons，作者和许可证写在 `_data/places.yml` 和文章的 `cover_credit` 里（CC BY / CC BY-SA 要求署名，换掉之前请保留）。大阪照片是本人拍摄。
地图底图：© OpenStreetMap contributors © CARTO。
