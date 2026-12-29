# 苍雾残响（Haze Reverb / 苍雾世界）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [x] Unity
  - [ ] Cocos
  - [ ] LayaAir

- 标记
  - [x] TODO
  - [ ] 停更
  - [ ] 关服

---

展示成果环节，萝莉世界，动作有点少但是分辨率相当优秀，线条很清晰。可以给到 8.0

![image-20260116001841378](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601160018629.webp)

![image-20251203220318861](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512032203044.webp)

![image-20251203221718797](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512032217956.webp)

![image-20251203220619950](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512032206157.webp)

![image-20251203220945633](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512032209863.webp)

![image-20251203221414541](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512032214786.webp)

![image-20251203221907231](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512032219455.webp)

### 资源

官网的PC是模拟器版本，自动下载mumu模拟器，太神人了。

现在二油体积越来越大了，随便下一个都10G起步。。。

[APK-Link](https://d-02.winudf.com/b/APK/Y29tLnRpbmd6aG91LmN3Y3h0dy5xb29hcHBfMTVfYWJkZDhjYzk?_fn=6JK86Zyn5q6Y6Z-_XzEuMC4xM19BUEtQdXJlLmFwaw&_p=Y29tLm5pY2VnYW1lLmN3Y3g%3D&download_id=1499501989503793&is_hot=false&k=2b4e3f742d08563945b8ae0eefaf9a2e690ebf42)或者你去QOO搜一下，油管也有官方频道。这个APK里面啥都没有，不用拆了，需要热更新资源。

### 路径

路径如图

![image-20251107130221788](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511071302836.webp)

yooasset框架，文件名是无规则的，而且很散，没法寻找特定部分。

只能全部导出。

### 解密&导出

无加密，直接导出即可。

目录都分为`data` 和 `info` 两个部分，info不用管。

筛选`TextAsset`  `Texture2D` 搜索`assets/aboriginal/role`，按名称顺序排序。

![image-20251107153458184](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511071535356.webp)

从`heiyu_bg`开始，之前的部分是Q版小人，后面的是立绘，shitf一路选中到最后一项然后导出选择的部分。

用 [ReplaceFilesExt.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ReplaceFilesExt.py) 批量去掉 `.prefab` 后缀，就能看到完整的 Spine 文件结构。把 `INPUT_PATH` 指向导出目录，设置 `SrcEXT=".prefab"`，`DstEXT=""`。

先用 `DRY_RUN=True` 预览，确认后改为 `False`。重名时脚本会删除较小的文件，大小相同则删除源文件。

导出路径选择容器路径，中间有很多目录是只有图标没有模型的。
