# 银与绯（Silver and Blood）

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

官服下载，最好下PC版本的（模拟器改文件有点麻烦），20G大小。。。

[银与绯-暗黑哥特幻想RPG](https://yyf.moonton.com/)

![image-20251030182434429](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510301824751.webp)

### 3D模型路径

先修改和谐文件配置：local -> global 找到如下文件

![image-20251030214022273](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510302140314.webp)

把内容修改为以下代码，也就是把`local` 更改为 `global`，**不需要加任何其他东西**，注意**等号后面有个空格**。

```c
resourceVersion = global
```


下载完之后打开游戏目录，按照文件夹大小一路找最大的找到如下路径

![image-20251030212057487](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510302120545.webp)

模型大概率就在ABResource里面，但是这里的资源文件并不是常规的bundle文件，只有unity3d文件而且非常多

![image-20251030212244185](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510302122224.webp)

看了下立绘的风格，应该是spine，搜索一下关键词，找到了画布，可以确定这里的立绘大部分是spine的。

开始筛选文件，根据以往的经验，这些立绘肯定不会放在一个文件里，大概的大小是5M~20M左右，命名应该是相对统一的。

按照名称排序，可以找到这些C开头的文件：

可以猜测Base应该是指的角色初级形态，final是最终形态。

![image-20251030213758891](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510302137960.webp)

中间的应该是人名，打开`silver and blood wiki`找一下角色人名

[Category:Characters - Silver and Blood Wiki](https://silverandblood.wiki.gg/wiki/Category:Characters)

可以发现`Ami` `Aiona`等人名能够对应上，所以可以确定C表示`Character`，这些文件很有可能就是Spine模型的打包，事情真的会有这么顺利吗？

![image-20251030214255817](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510302142900.webp)

### 解密

尝试解包`unity3d`文件，用常规的AssetStudio都不行，应该是加密过了。





Ok下一个游戏就干这个

不过打开一看发现这个贴图应该是游戏内3D建模贴图。。。走错路了。

![image-20251031000428346](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510310004389.webp)

![image-20251031000320941](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202510310003107.webp)

### Spine模型路径

去根目录下搜一下人名`Hati`，根据这个大小和命名方式啊，不难判断应该是这个文件。

![image-20251031001104827](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510310011880.webp)

`.\SilverAndBlood\SilverAndBlood_Data\dragon2019\assets\Global_Res\HQ\UI`

注意这里是`Global_Res`

这里的`dragon2019`就是之前修改和谐文件配置的时候的目录。

与之前文件命名风格一致，后面的3kb的hero_place前缀文件并不需要，按需提取。

![image-20251031105110007](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510311051083.webp)

使用AS导出，同样选择过滤`TextAsset` `Texture2D`

藏的确实有点深，可以看到用的spine版本是`4.1.24`

这里的Spine没有自带背景图片，应该是放在了别的地方。

![image-20251031001413056](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510310014140.webp)

### 导出处理

选择导出分类为按照源文件名字分类

![image-20251031112221899](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510311122951.webp)

这样导出来的目录结构就是

```c
D:\Assets\
 ├─ acappella_base.unity3d_export\
 │   └─ CAB-15287f506ab9b838a573d4862420933f\
 │       ├─ a.skel
 │       ├─ a.atlas
 │       └─ a.png
 ├─ other_model.unity3d_export\
 │   └─ CAB-xxxxxx\
 │       └─ c.png
```

然后我们只要把根目录的`.unity3d_export`删除，然后把CAB目录的文件移动到根目录即可

处理前目录结构：

![image-20251031114010533](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202510311140580.webp)

处理后：

![image-20251031115052186](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510311150228.webp)

![image-20251031115116416](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510311151463.webp)

`ProcessDir.bat` 根目录的`.unity3d_export`删除，然后把CAB目录的文件移动到根目录

[DelDirSuf(.unity3d_export)&MvCAB.bat](https://github.com/violet-wdream/.Scripts/blob/69d585f966ad195311962da4aa463819278d7792/DelDirSuf%28.unity3d_export%29%26MvCAB.bat)

导出的 `.skel` 和 `.atlas` 文件末尾多了一层 `.prefab`。用 [ReplaceFilesExt.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ReplaceFilesExt.py) 去掉这一层，比如 `hero.skel.prefab` 会变成 `hero.skel`。

把 `INPUT_PATH` 指向导出目录，设置 `SrcEXT=".prefab"`，`DstEXT=""`。先用 `DRY_RUN=True` 预览，确认后改为 `False`。重名时脚本会删除较小的文件，大小相同则删除源文件。

![image-20251031120152516](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510311201560.webp)
