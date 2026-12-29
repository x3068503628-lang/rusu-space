# Rusu · 个人网站（Astro 5 + Markdown）

极简暖纸 Bento 桌面风个人空间，自带**零代码可视化外观设计与内容管理面板**（仅在本地 `npm run dev` 预览时显示，正式打包 `npm run build` 上线后自动隐藏）。

## 本地运行

```bash
npm install     # 安装依赖（已完成）
npm run dev     # 启动本地预览（http://127.0.0.1:4321）
npm run build   # 构建纯静态文件到 dist/
```

## 怎么在网页里零代码更新内容？

1. **绑定社交媒体 & 调整外观**：打开首页点右下角 **「调整外观」**，在 **「资料社交」** 分页填入 GitHub、B站、小红书、抖音、微博、邮箱或微信号，点 **「保存到项目」** 即可。
2. **写文章 / 发文章**：点首页右上角 **「写文章」**（或访问 `/write`）打开双栏 Markdown 编辑器，支持导入本地 `.md`、上传封面图与正文插图、实时预览、存草稿与发布；文章页点「编辑文章」可修改，文章列表点「管理」可批量删除。
3. **发作品 / 照片集 / 推荐分享 / 友链 / 关于页**：进入 `/projects`、`/photos`、`/share`、`/bloggers`、`/about` 后点右上角 **「编辑」** 即可直接上传、添加、修改或删除内容（照片集支持单张精填或批量快传，首页顶部拍立得卡片也会自动联动展示精选照片）。

## 本地文件存储位置

- 外观配色与社交链接：`src/data/design.json`
- 照片集 / 推荐分享 / 友链 / 关于页：`src/data/photos.json`、`src/data/share.json`、`src/data/bloggers.json`、`src/data/about.json`
- 文章与作品（Markdown）：`src/content/blog/`、`src/content/projects/`
- 上传图片：`public/images/uploads/`
