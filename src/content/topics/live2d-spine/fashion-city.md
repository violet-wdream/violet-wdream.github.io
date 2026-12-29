# 时尚百货城（Fashion Mall / Fashion Mall City）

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

1. APK  `/assets/assets/resources/`
   1. import
   2. native
2. UPDATE `/data/user/0/com.tomato.android.ssbhc/files/update-assets/assets/resources/`
   1. import
   2. native
   3. `config.json`

复制到本地后合并，使用UPDATE覆盖掉APK中的重复文件。



部分骨骼位于import内部，所以说cocos的分类纯属折磨人

[extract_atlas_skel_from_json.py](https://github.com/violet-wdream/.Scripts/blob/main/CocosFileProcess/extract_atlas_skel_from_json.py)
