# 雷索纳斯（Resonance Solstice）

- 模型类型
  - [x] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [x] Unity
  - [ ] Cocos
  - [ ] LayaAir

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

---

鉴赏环节。7.5分

![image-20260129232827779](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292330093.webp)

![image-20260129232956280](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292329427.webp)

![image-20260129233644782](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292336889.webp)

![image-20260129233048646](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292333581.webp)

![image-20260129233741211](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292337326.webp)

![image-20260129233853304](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292338416.webp)

![image-20260129234028286](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292340422.webp)

![image-20260129234224145](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292342297.webp)

### 游戏资源

来自mumu模拟器（官服），官b同服，无和谐。

### 路径

#### APK

只有一些预览图（roleplus）和小人spine （role enemy），

![image-20260129190315766](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601291903948.webp)

#### 热更

![image-20260129231010043](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292310183.webp)



### 解密

查看文件内容，发现文件头，版本号都是正常的。

导入MOD版本AS发现是UnityCN









### 导出

`assets/gameres/res/spine/portrait/lh`

`assets/gameres/res/spine/player`

`assets/gameres/res/spine/npc/lh`

导出后用 [ReplaceFilesExt.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ReplaceFilesExt.py) 去掉 `.asset` 后缀。把 `INPUT_PATH` 指向导出目录，设置 `SrcEXT=".asset"`，`DstEXT=""`。

先用 `DRY_RUN=True` 预览，确认后改为 `False`。重名时脚本会删除较小的文件，大小相同则删除源文件。
