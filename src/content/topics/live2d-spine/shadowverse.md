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

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251710989.webp" alt="image-20260125171018850" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251709779.webp" alt="image-20260125170921465" style="zoom:50%;" />

模型

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251610168.webp" alt="image-20260125161027991" style="zoom:50%;" />

tosaka

![image-20260125161217824](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251612938.webp)

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251613470.webp" alt="image-20260125161310344" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251616883.webp" alt="image-20260125161623981" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251622755.webp" alt="image-20260125162241603" style="zoom:50%;" />

![image-20260125162157401](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251621485.webp)

### 游戏资源

来自QOO  [Download\] Shadowverse | Japanese - QooApp Game Store](https://apps.qqaoop.com/en/app/3216)



### 路径

#### APK

APK体积40M很小，没看。

#### 热更资源路径

立绘都在a目录下，其他的是音频之类的。

![image-20260125153317195](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601251533362.webp)



### 处理

a目录导入AS，设定unity版本号2020.3.29f1

搜索

spine立绘

`assets/_wizardresources2/resources/jpn/ui/classchar/prefab`卡牌立绘

`assets/_wizardresources2/resources/jpn/ui/uispine/prefab` 海报立绘

`assets/_wizardresources2/resources/jpn/story/character` 角色立绘

`card` 卡牌静态立绘

1. 用 [ReplaceFilesExt.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ReplaceFilesExt.py) 修改后缀。设置 `SrcEXT=".prefab"`、`DstEXT=".json"`，把 `INPUT_PATH` 指向导出目录。先用 `DRY_RUN=True` 预览，确认后改为 `False`。重名时脚本会删除较小的文件，大小相同则删除源文件。
2. 用 [merge_alpha.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/merge_alpha.py) 合并 Alpha 通道。把 `TARGET_DIR` 指向素材副本。脚本会覆盖同名 PNG，合并成功后删除 Alpha 图和非 PNG 原图。
3. 把 [sort_spine_by_name.py](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/Sort/sort_spine_by_name.py) 的 `INPUT_PATH` 设为合并后的素材目录，按 `.atlas` 文件名整理模型。如果骨骼或贴图缺失，或有重名的 PNG，脚本会跳过整组。
