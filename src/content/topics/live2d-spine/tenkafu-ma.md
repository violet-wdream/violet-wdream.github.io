# 天下布魔（TenkafuMA: Diablo's Harem）

- 模型类型
  - [ ] Live2D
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

包名com.pinkcore.tkfm.erolabs

产品展示。有点重口，包括但不限于南梁、仁寿、巨物等等。

有些模型的表情会默认全部开启，导致五官重叠了好几次，需要在插槽关闭Emo这一列；同时脸部缺失是没有启用皮肤

![image-20251205123930519](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512051239666.webp)

![image-20251205124044614](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512051240798.webp)

![image-20251206103445663](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512061034859.webp)





### 资源

[天下布魔](https://www.ero-labs.com/zh/game/tenkafuma-diablos-harem)

### 路径

![image-20251205111720363](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512051117496.webp)

### 导出



搜索`Assets/ResourcesBuild/spinechar/cb`和`Assets/ResourcesBuild/avgcg/cg`

按照容器路径排序，筛选类型导出

### 合并alpha通道

这里所有图片的 Alpha 通道都单独存放，用 [merge_alpha.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/merge_alpha.py) 把它们合回原图。

把 `TARGET_DIR` 指向素材副本。脚本会覆盖同名 PNG，合并成功后删除 Alpha 图和非 PNG 原图。
