# 花亦山心之月（The Moon in the Heart of Flowers and Mountains）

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

![image-20260214004413769](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602140044073.webp)

![image-20260214004604893](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602140046073.webp)

文件乱七八糟的，同时部分spine是自定义格式的，把动作和基础骨骼分离开了，而其他部分则是可以正常播放的。

### 资源路径

APK

![image-20260213115639385](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602131156576.webp)

1. ab文件
2. spineanimations目录下都是.spineani文件，也就是自定义spine中被分离开的动作。



Update 

结构与APK完全一致。

![image-20260213115812899](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602131158948.webp)

1. ab文件
2. assets目录下找到spineanimations

合并一下两个spineanimations目录，同名文件保留来自Update的。

```json
├─ APK
├─ Update
└─ spineanimations
```

### 导出

#### Spine





搜索

1. `assets/rescollection/prefabs/spine/spinedynamic`
2. `assets/art/spine`

不分组导出（把skel atlas png都放在一个目录，记为RES），因为如果按照容器路径导出，会有部分的atlas和png放一起，但是skel单独放在另一个目录下。

然后再把之前的`spineanimations`的所有.spineani文件也放到这个混合目录RES下。这样skel atlas png spineani 都在同一个目录RES之下。

用 [ReplaceFilesExt.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ReplaceFilesExt.py) 批量去掉后缀。把 `INPUT_PATH` 指向 `RES`，保持 `DstEXT=""`，依次把 `SrcEXT` 设为 `.txt`、`.bytes`、`.asset`、`.prefab`，分四次处理。

每次先用 `DRY_RUN=True` 预览，确认后改为 `False`。重名时脚本会删除较小的文件，大小相同则删除源文件。

#### Live2d

就10个，嫌麻烦就算了吧。

目前没找到既能处理加密又能一键导出Live2D的AS。所以多处理一步。





### 解析Spine自定义格式

[TheMoonlitOath/MergeSkelAndAni.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/TheMoonlitOath/MergeSkelAndAni.py)

```c
Spine_Animation_o *Spine_SkeletonData__ParseBinaryAnimation
Spine_Animation__Deserialize
```

具体的解析细节太多，大致就是主体部分转为json后animations是空的，然后用spineani提取animations部分的数据，不展开介绍了。自定义改动的部分太多了，14种TimeLine几乎都改了，包括但不限于自定义读取方式以及大端读取。参考IDA反编译代码、SpineSkeletonDataConverter以及LLM炼丹。

目前解析的模型都可以正常运作，只有一个模型解析有略微的问题`Senior_Yunwuji_Rw.json`

```json
---> System.ArgumentException: Color hexidecimal length must be 8, recieved: 5FAFFFFFF (Parameter 'hexString')
[E]2026-02-14 00:40:04 - Failed to load: D:\Tools\UsefulTools\MuMu\Shared\Download\花亦山\output\TMP\Senior\Senior_Yunwuji_Rw\Senior_Yunwuji_Rw.json, Failed to load spine with version '3.8'
```

手动改为`5FAFFFFF`，应该是多了一个F

![image-20260214005123535](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602140051574.webp)



### 分类

把 [sort_spine_by_name.py](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/Sort/sort_spine_by_name.py) 的 `INPUT_PATH` 设为 `RES`。脚本会把同一个模型的 `.atlas`、同名的 `.skel` 或 `.json` 和图集引用的 PNG 放进同名目录。遇到缺失文件或重名 PNG 时会跳过整组。
