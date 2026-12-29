# 女武神契约（OmniHeroes）

- 模型类型
  - [ ] Live2D
  - [ ] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [x] Cocos
  - [ ] LayaAir

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

---

懒得管了，找不到路径的基本都是一些UI相关的图片，之前也是这样，不知道是不是就这样设计的。

1. 依据`config.json`分类，脚本跟之前那个一样 [SortUuid36Files.py](https://github.com/violet-wdream/.Scripts/blob/main/CocosFileProcess/SortUuid36Files.py)

3. 之前用 `astcenc` 转 PNG 有点慢。现在把 ASTC 贴图放进 `data/`，用 [Texture2Png.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/Texture2Png.py) 转换，输出在 `result/`。不同目录下的同名贴图要分批处理。
