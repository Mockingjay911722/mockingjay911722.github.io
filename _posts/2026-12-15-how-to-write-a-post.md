---
layout: post
title: 示例：怎么写一篇游记
location: Leiden, Netherlands
lang: zh
cover: /assets/img/travel/japan-trip.jpg
cover_credit: 大阪的日落 · 摄影：Siquan
---

这是一篇**示例文章**，用来演示游记的写法，可以直接删掉。

每篇游记就是 `_posts/` 文件夹里的一个 Markdown 文件，文件名格式是 `年-月-日-英文短标题.md`。文件开头 `---` 之间的部分叫 front matter，写标题、地点、封面图等信息；下面就是正文。

## 插入照片

把照片放进 `assets/img/travel/`，然后在正文里写：

```markdown
![图片说明](/assets/img/travel/你的照片.jpg)
```

## 插入视频

YouTube 视频可以直接贴 iframe；自己的短视频（mp4）放进 `assets/video/`，然后写：

```html
<video src="/assets/video/clip.mp4" controls playsinline></video>
```

详细说明见仓库里的 README。
