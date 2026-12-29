# 来自黑洞的旅人（Mobile Goddess）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [ ] Cocos
  - [x] LayaAir

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

---

### 资源位置

热更新资源

`/storage/emulated/0/Android/data/com.lzhddlrcs.yf/cache/gameRes/localRes/webp/res/crypto/`

APK

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202606291608393.png" alt="image-20260629160850270" style="zoom: 50%;" />





















































### 数据处理

所有的`.png`都是webp格式的，需要把webp转png。skel/atlas/png都是同样的加密方式处理的。

APK里面还有个 `gameres.zip` 加密过了，不知道是什么，自行研究吧。

1. [Webp2Png.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/Webp2Png.py)
