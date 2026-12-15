# TODO

## 已完成
- [x] `site-footer` 底部留白与 Live2D 浮窗脱离文档流修复
- [x] Live2D 框架升级为 `untitled-pixi-live2d-engine` + Spine 多版本（3.8/4.1）并入展馆
- [x] 双主题信号色修正（亮 `#22BBFF` / 暗 `#FFEE00` & `#8C8900`）
- [x] 首页 HUD 欢迎区与终端细节打磨
- [x] 大资源迁出至 Cloudflare R2（`cdn.wdream.site`），仓库移除 `assets/` 跟踪并支持 dev 本地代理
- [x] 新增独立模型展馆 `/gallery`（`LIST / POSTER` 视图、HitArea、画质预设）
- [x] 新增模型图标自动化裁剪与人工校准流水线 `/icon-pipeline`
- [x] 评论系统迁移为 Giscus（支持明暗主题同步）

## 待办
- [ ] 全量跑通 `/icon-pipeline` 147 个模型图标 `APPLY` 生成并核对 `HIGH / MED / LOW` 队列
- [ ] 3D 模型点阵采样渲染实验
- [ ] 番剧页 `/anime` 升级为纵轴 Timeline（图标 + 标题 + 链接）
- [ ] 新增 `/game` 游戏评测页、更新 `/tool` 页
- [ ] 复刻明日方舟官网轮播交互（`ak.hypergryph.com/#more` 风格）
- [ ] 清理未被引用的历史模型资源与 R2 边缘缓存规则调优
