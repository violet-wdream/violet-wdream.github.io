# TODO

## 已完成
- [x] `site-footer` 底部留白与 Live2D 浮窗脱离文档流修复
- [x] Live2D 框架升级为 `untitled-pixi-live2d-engine` + Spine 多版本（3.8/4.1）并入展馆
- [x] 双主题信号色修正（亮 `#22BBFF` / 暗 `#FFEE00` & `#8C8900`）
- [x] 首页 HUD 欢迎区与终端细节打磨
- [x] 大资源迁出至 Cloudflare R2（`cdn.wdream.site`），仓库移除 `assets/` 跟踪并支持 dev 本地代理
- [x] 新增独立模型展馆 `/gallery`（`LIST / POSTER` 视图、HitArea、画质预设）
- [x] 新增模型图标自动化裁剪与人工校准流水线 `/icon-pipeline`（已为 165 个模型生成头像和缩略图）
- [x] 评论系统迁移为 Giscus（支持明暗主题同步）
- [x] ACG 档案 `/acg` 接入 Bangumi 公开收藏，支持动画、游戏、音乐、书籍和三次元分类、时间轴和海报墙

## 待办
- [ ] 继续全站加载优化，补测移动展馆与 Spine、真实 Giscus 和多页缓存，见[性能记录与接续清单](docs/PAGE_LOAD_PERFORMANCE.md#接续清单)
- [ ] 3D 模型点阵采样渲染实验
- [ ] 新增 `/game` 游戏评测页、更新 `/tool` 页
- [ ] 复刻明日方舟官网轮播交互（`ak.hypergryph.com/#more` 风格）
- [ ] R2 边缘缓存规则调优
- [ ] picgo上传webp压缩优化
- [x] 文章标题 == 去掉
- [ ] 碧蓝航线下载器
