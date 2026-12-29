# 影之诗（Shadowverse）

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

鉴赏环节。7.0分

海报

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251710989.png" alt="image-20260125171018850" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251709779.png" alt="image-20260125170921465" style="zoom:50%;" />

模型

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251610168.png" alt="image-20260125161027991" style="zoom:50%;" />

tosaka

![image-20260125161217824](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251612938.png)

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251613470.png" alt="image-20260125161310344" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251616883.png" alt="image-20260125161623981" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251622755.png" alt="image-20260125162241603" style="zoom:50%;" />

![image-20260125162157401](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251621485.png)

### 游戏资源

来自QOO  [Download\] Shadowverse | Japanese - QooApp Game Store](https://apps.qqaoop.com/en/app/3216)



### 路径

#### APK

APK体积40M很小，没看。

#### 热更资源路径

立绘都在a目录下，其他的是音频之类的。

![image-20260125153317195](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601251533362.png)



### 处理

a目录导入AS，设定unity版本号2020.3.29f1

搜索

spine立绘

`assets/_wizardresources2/resources/jpn/ui/classchar/prefab`卡牌立绘

`assets/_wizardresources2/resources/jpn/ui/uispine/prefab` 海报立绘

`assets/_wizardresources2/resources/jpn/story/character` 角色立绘

`card` 卡牌静态立绘



后缀prefab改为json

[.Scripts/SpineFileProcess/SuffixConverter.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/SuffixConverter.py)

合并alpha通道

[.Scripts/Png/MergePngAlpha.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Png/MergePngAlpha.py)

模型分类

[.Scripts/Sort/SortAtlas&Skel&png(Any) v1.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/Sort/SortAtlas%26Skel%26png(Any).py)
