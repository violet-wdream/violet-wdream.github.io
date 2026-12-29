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

![image-20251205123930519](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512051239666.png)

![image-20251205124044614](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512051240798.png)

![image-20251206103445663](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512061034859.png)





### 资源

[天下布魔](https://www.ero-labs.com/zh/game/tenkafuma-diablos-harem)

### 路径

![image-20251205111720363](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512051117496.png)

### 导出



搜索`Assets/ResourcesBuild/spinechar/cb`和`Assets/ResourcesBuild/avgcg/cg`

按照容器路径排序，筛选类型导出

### 合并alpha通道

所有的图片的alpha通道都被分离出来了，需要合并

[.Scripts/Png/MergePngAlpha.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Png/MergePngAlpha.py)
