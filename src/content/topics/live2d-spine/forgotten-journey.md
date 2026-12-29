# 遗忘之旅（Forgotten Journey）

- 模型类型
  - [ ] Live2D
  - [x] Spine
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

1. .jn
2. .atb
3. .pvr.ccz

搜关键词`.jn / .atb`

```c
BattleLayer::createHero
spUtil_readFile
spAtlas_create
spSkeletonJson_readSkeletonDataFile
cocos2d::FileUtils::getInstance
cocos2d::FileUtils::FileUtils
cocos2d::FileUtils::DecodeFile
cocos2d::ZipUtils::decodeEncodedPvr
```


















虽然有 `decodeEncodedPvr` 但是实际上pvr都没有加密



把 `.pvr.ccz` 放进 `data/`，用 [Texture2Png.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/Texture2Png.py) 转成 PNG。例如 `data/hero.pvr.ccz` 会输出为 `result/hero.png`。不同目录下的同名贴图要分批处理。

接着把 `.atlas` 里的贴图后缀改成 `.png`。

[Atlas_ext2png.py](https://github.com/violet-wdream/.Scripts/blob/9c2f4b61f5dea4b72587a81d90260a6a90f29e5e/SpineFileProcess/Atlas_ext2png.py)
