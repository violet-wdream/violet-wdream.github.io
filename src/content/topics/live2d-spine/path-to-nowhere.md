# 无期迷途（Path to Nowhere）

- 模型类型
  - [x] Live2D
  - [ ] Spine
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

获取新模型有点麻烦，但是这个立绘的质量太值了。

下载资源13G，模拟器国服，反和谐。

2025.11.4-19:51

展示成果先，目前已经更新的L2D都找到了。

![image-20251104193804247](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511041938746.webp)

论坛里有人求的浪里白条

![image-20251104195117869](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511041951144.webp)

[禁闭者 - 无期迷途WIKI_BWIKI_哔哩哔哩](https://wiki.biligame.com/wqmt/禁闭者)可以搜角色，然后看英文名

比较傻鸟的几个名字对照，但是它游戏文件里有的就用拼音。。。

1. 安-Anne / tuoqier （可能是真名吧）
2. 观星者-Anarkia（可能是真名吧）
3. 白逸-Bai Yi/linglan （可能是真名吧）
4. 卡门奈特-Cab/Cabernet 省略了一半
5. 卡米利安-Chameleon 为什么不是卡密利涅
6. 科希-Crache 英文是痰的意思。。
7. 切尔西伯爵-Countess Chelsea/fupo  夹带私货了（富婆）
8. 伊琳娜-Eirene/heli （可能是真名吧）
9. 雷温-Eleven （内涵怪奇物语11？）
10. 加洛法诺-Garofano（意大利语-康乃馨）
11. 伊帕希娅-Hypatia （世界上第一位女数学家）
12. 伊格尼-Ignis/eagle
13. 伊蕾娅-Irrheia
14. 茉莉-Jasmine （直译）
15. 雷比尼斯-Labyrinth/renou （可能是真名吧）
16. 拉弥亚- Lamia/拉弥业
17. 露薇娅·蕾 -  Luvia Ray/luweiyalei
18. L.L-小写的ii，看着像II
19. 丽莎-Monalisa （蒙娜丽莎）
20. 麦昆-Mcqueen
21. 赫罗-Mojila
22. 佩姬-Peggy/qiao （可能是真名吧）
23. 普希拉-Peggi （竟然不是佩姬）
24. 派尔琪雅-Pylgia
25. 芭·菲-Parfait （巴菲特）
26. 罗睺-Rahu
27. 露莉艾卡-Roulecca / kuangdu  （狂赌）
28. 渡鸦-Raven （谐音雷温。。）
29. 瑞思-Rise （算音译么。。）
30. 娜恰-Snake （本体是蛇）
31. 瑟琳-Shalom
32. 源津-Shin
33. 蓟-Thistle （直译）
34. 维多利亚-Victoria/bai （可能是真名吧）
35. 蓝鹫 - Vautour Bleu （法语）
36. 曜-Yao （卧槽，农）
37. 萦萦-yingying （gxyy）
38. 艾恩-xinxiya

目前解的槽点最多的游戏。。。

国服真是b事多，导出来缺这缺那。。。建议下载外服。



内存24G以上，16G内存不建议尝试，电脑容易卡死，24G内存解包完都卡的批爆。

[夸克网盘分享](https://pan.quark.cn/s/99196abab745#/list/share) Liv2D资源 2025-2更新，来自网友[无期迷途解包 - 讨论 - Live2DHub](https://live2dhub.com/t/topic/4114)



[无期迷途即将下架皮肤一览_哔哩哔哩_bilibili](https://www.bilibili.com/video/BV1uCSaYBEcc?spm_id_from=333.788.recommend_more_video.0&trackid=web_related_0.router-related-2206146-j9vhc.1762012978487.264&vd_source=cc62639f8cba7649c1be3fdeff181bb1)

目前下架皮肤全在。









### 反和谐

国际服比国服晚3个月，没有和谐。

目标文件`localize_settings.json`路径

![image-20251101225959285](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511012259349.webp)

修改为以下内容（true改为false），如果模拟器内不能修改就复制一份到PC然后改好替换文件。

```json
{
  "IsLocalize": false
}
```

然后打开游戏，就会发现自动更新了一个`fs_anti`文件夹

![image-20251101230318625](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511012303691.webp)

说明修改成功了，打开这个文件夹也可以看到有`anti_harmony`字样的文件。

![image-20251101230916420](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511012309488.webp)

### Live2D路径（重点）

真想吐槽一下他这个游戏的资源修复功能，竟然是把文件全删了重下。我还想着反和谐了要不要修复下资源，byd重新下载13G文件:angry:

==重点来了==

如果你单独提取了下面的三个部分的哪个部分，你都无法得到一个完整、正常的模型。

找到这个目录，这个是常规资源Part1，应该说这个是热更新资源，最近的修改是10.24

`Android > data > com.zy.wgmt.cn > files > fs > asset`

这个是常规资源Part2，这个应该是静态资源，上一次修改是在4.16

`Android > data > com.zy.wgmt.cn > files > fstier1 > asset`

先把Part1和Part2合并，选择替换重复文件（如果有），把这个合并的文件放到同一个文件夹fs里面。

![image-20251103200829492](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511032008532.webp)

这个是反和谐资源，就6个模型，这是Part3

`Android > data > com.zy.wgmt.cn > files > fs_anti`

这个不要合并，单独提取，会提取出来没加布料的贴图，替换和谐过的贴图即可，其他文件不要替换！

> 因为这里我用国际服合并的Part1 Part2导出的模型是完整的，只是国际服版本落后3个月，所以少了几个模型，国服我合并了三个Part然后导出来的模型是全的，但是很多模型少了动作！！！所以我猜测第三个部分是特殊和谐资源，不能和主体合并。

到这里合并完成后就可以使用特供版AS一键导出了。



Raz版本的AS没有一键导出Live2D模型，能导出模型的就不能解密。。。

















不看解密可以跳到  [直接导出](#直接导出)



















在导入Unity时，model3.json和moc3都会被转换成MonoBehaviour，但是容器路径被处理了

并不是原生L2D的文件，所以没法直接导出。

建议导出目录选择为容器路径

![image-20251102120848438](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511021208497.webp)

选择导出这几个部分导出。

1. Monobehaviour （需要的motions/moc3）
3. Texture2D

![image-20251102121031062](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511021210123.webp)

按大小排序，这个最大的json文件就是moc3文件。

![image-20251102120950724](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511021209781.webp)



#### json转moc3

[Live2DHub](https://live2dhub.com/t/topic/3342/4)

**可以直接导出raw数据，然后删除头部的脏数据，使文件头为MOC，然后修改拓展名moc3即可使用，不用导出json然后转moc3。**

如果非要导出json，使用脚本提取moc3文件（把json文件的_bytes数组合并**合成完整的二进制文件**）。

[Json2Moc3.py](https://github.com/violet-wdream/.Scripts/blob/main/Live2DFileConvert/moc3/Json2Moc3.py)

现在得到了moc3文件就可以让模型呈现静态场景了，但是还需要动作。

![image-20251102114948690](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511021149782.webp)

#### Fade转motion3.json （不会）

普通版 [Fade2Motion3.js](https://github.com/violet-wdream/.Scripts/blob/main/Live2DFileConvert/motion3/Fade2Motion3.js) 读取的是 `ParameterIds`。这批 `.fade.json` 用的是 `ParameterIdHashes`，所以当时改用了 [Fade2Motion3(Hash).js](https://github.com/violet-wdream/.Scripts/blob/0b8ef2addeb23a9f52d5c44435691c4384fee45b/Live2DFileConvert/Fade2Motion3%28Hash%29.js)。

把脚本放在 `.fade.json` 所在目录，用 Node.js 运行。

```sh
node "Fade2Motion3(Hash).js"
```

生成的 `.motion3.json` 里仍然是参数的哈希值，缺少原始参数名，动作还不能直接用。

需要用原始的参数名还原，但是这些参数非常多而且不标准，所以没有确切的算法是不可能全部完美处理的。

这里有304个参数。

![image-20251103001829687](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511030018729.webp)

之前尝试导出的Animator提取二进制中可见的`Param`关键字词语，是不一定完全准确的，有的参数没有Param这个子串所以并不严谨。

? -> Parameters –hash–> hashTable<hash, pid>

fadeMotionlist -> pid -> fade -> motion3 (hash) –hashTable–> motion3  





#### 生成model3.json

这个比较简单，根据motions目录下的文件填充即可。

可以用L2DViewer生成配置文件model3.json。



### 直接导出

`export > Live2D Cubsim Model`



2025.11.4 导出233个L2D模型（仅包括角色）。

### 2025.11.10
2025.11.10更新了蓝鹫的皮肤。实际上皮肤文件是11.6更新的这三个。

![image-20251118200801886](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511182008959.webp)

但是如果你用AS单独提取是无法识别L2D模型的，需要再和`c45e2dbc0ac4e142.bundle`一起提取，这个文件应该在fs或者fstier1目录下面，可以搜一下。

可以理解`c45e2dbc0ac4e142`是一个辅助文件，PtN版AS需要读这个文件来识别模型，具体原因还不清楚。

这就是为什么之前两个Part的文件单独提取无法识别L2D模型。

![image-20251118201417665](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511182014224.webp)

等11.20大更新，再次验证。

11.20更新是包体更新，需要重下游戏，文件在fs目录下，证实了`c45e2dbc0ac4e142`是辅助文件，解出了这次更新的几个皮肤，卓娅的红颜色的皮肤打开有点问题，需要用PS把纹理图的黑色色块擦掉，不然全挡住了。

![image-20251121123056618](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511211230847.webp)

同时得出结论：后续更新的皮肤都会在fs路径下。









### 2026.5.14

使用AS版本为[aelurum/AssetStudioMod](https://github.com/aelurum/AssetStudioMod)

建议工作目录结构

```
Fade
- *.fade, *.fadeMotionList
Textures
- *.png
TexturesMeta
- *.dat
Moc3Json
- *.json
Output
- model_1
- motions
- *.motion3.json
- textures
- *.png
- *.moc3
- *.model3.json
- ...
- model_n
```

因为大部分容器路径被破坏了，所以处理步骤十分繁琐。



1. 导出动作，搜索`.fade`导出所有模型的所有`fade`动作，以及`.fadeMotionList`到 Fade 目录

注意这里需要修改导出设置，因为需要pathID来进行分类。

![image-20260516164351007](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202605161643089.webp)

2. 导出贴图，搜素`texture_0`，筛选文件类型`Texture2D`导出到Textures目录，导出设置同步骤1。

3. 导出贴图元数据，正则匹配搜索`.*\.(1024|2048|4096)\.bundle$`，筛选文件类型`AssetBundle`导出到 TexturesMeta 目录，导出设置

![image-20260516164457644](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202605161644718.webp)

![image-20260516143700531](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202605161437648.webp)

4. 导出moc3，筛选文件类型`MonoBehaviour (Live2D Model)`，导出到 Moc3Json 目录，导出设置同步骤3

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202605161545412.webp" alt="image-20260516154506250" style="zoom: 67%;" />

5. moc3转换，读取 Moc3Json 目录把json转换为moc3格式，同时输出到 Output 目录下同名模型目录。

6. fade动作转换，读取 Fade 目录把所有的fade动作转换为对应的json格式，也就是`.motion3.json`，同时根据`.fadeMotionList`将转换后的动作输出到 Output 目录下同名模型目录（的 motions 子目录）。

7. 贴图分类，通过解析元数据获取pathID，然后通过pathID将相应贴图输出到 Output 目录下同名模型目录（的 textures 子目录）。

8. 遍历各个 Output 目录下模型目录，在其根目录下生成`.model3.json`



meta结构

```c
int name_len //4B
char bundle_name[name_len] // name_len B
// 这里需要对齐4个字节 align 4B
int preload_size //4B
struct {
int file_id //4B
int64 path_id //8B little-end
} preload[preload_size]

int container_size //4B
struct {
int hash_len //4B
char hash[hash_len] //hash_len B
//// 这里需要对齐4个字节 align 4B
int preloadIndex //4B
int preloadSize //4B
int file_id //4B
int64 path_id //8B
} container[container_size]
//...后面的没什么用
```

@-588627214321533275

@3599768868974006534

一些特别的东西

![image-20260518235320808](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202605182353928.webp)



### 2026.11.11

更新后登录界面找到 `资源管理`

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112019062.webp" alt="image-20261111201939905" style="zoom:33%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112020138.webp" alt="image-20261111202023833" style="zoom: 33%;" />

右上角`删除资源` 选中全部删除， 然后在`/storage/emulated/0/Android/data/com.zy.wqmt.cn/files/fsclassify/` 你会发现多了一个delete清单，里面是一些序列号。

这时关掉游戏重启。

![image-20261111202312373](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112023457.webp)

重新打开应该是这样子， 然后全部显示未下载。

<img src="https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202611112027430.webp" alt="image-20261111202739138" style="zoom:33%;" />

这时候把上面那个路径的 `res_base_classify_download.json` 手动删掉， 再选中所有live2d进行下载。

此时会出现一个下载的tmp文件，并不重要。

![image-20261111203110056](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112031134.webp)

下载完毕后会出现一个新的`res_base_classify_download.json`

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112044963.webp" alt="image-20261111204432883"  />

但是这里还有一个tmp文件没清理， 猜测是没有合并， 所以这里再次**重启游戏**。 这里清理了tmp文件，同时获得了一个体积更大的json

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112047063.webp" alt="image-20261111204711981" />

打开json， 大致为以下结构

```json
{
  "Generation": 8,
  "Infos": [
    {
      "Name": "/assets/51/51e24b5b24b62661.bundle",
      "Hash": "6b761c0daa8b9c176144cf8f2e867ef1",
      "Size": 903117,
      "Type": 0,
      "Version": "0"
    },
  ...
  ]
}
```

如果你在下载的时候抓包，不难分析得知URL的拼接方式为

`https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.5/classify/0/classify{Infos.Name}`

```python
urls = [base + i["Name"] for i in json.load(open(input_file, encoding="utf-8"))["Infos"]]
```

[UrlsDownLoader.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/DownLoad/UrlsDownLoader.py)

这里下载的就是所有的Live2d的文件，接下来分析下载完的bundles。

这里又做了一些处理，大致有这几种：一种就是常规的套了两层`UnityFS`魔数的（通常的AS都可以识别并导入）， 另一种是嵌入到bundles中的`MOC3`文件

如图，`UnityFS` 外层头 + `3COM` 自定义头

![image-20261111221517620](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112215706.webp)

然后 MOC3（正常的`MOC3头`+自定义`MBNK`签名 + 32 字节零填充） + 内层 `UnityFS AssetBundle`

![image-20261111221322055](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202611112213135.webp)

所以想用AS导出会比较麻烦， 不如用`UnityPy`组织一下轻松些。

1. 提取MOC3
2. 提取纹理， 这个倒是可以直接导出， 但是分类有点麻烦
3. 提取动作， 没有fade动作了， 只有clip， 所以需要转换一下曲线。

[ptn_live2d_export.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/PathToNoWhere/New/2026-11-11/ptn_live2d_export.py)  输入目录是之前下载的bundles。

引用的两个库是造的轮子（凑合用吧😩）在仓库里面， 不明白去deepwiki或者A一下吧。

```python
from Live2DFileConvert.motion3.Anim2motion3 import build_moc3_maps, animation_clip_to_motion
from Utils.Png.Texture2Png import decode_astc
```





### 抓包

使用Reqable进行后续操作。

#### Manifest（没什么用）

如果你需要精细到每个文件的话可能还有点用，只是获取部分文件的话就可以略过了。

fs路径下有一个`res_manifest`二进制文件，有很多可读文本且都是bundles文件，不难猜测应该是清单文件。

这个文件来自APK，并不是通过热更新下载的，所以没有直接获取的方式，只能通过下载APK再找到这个文件。

但是目前没有具体的解析办法，但是值得一提的是：可读的部分明显都是资产文件，所以只要把可读的部分提取出来即可（不确定是否会缺失内容）。可以尝试AddressbleToolspy。

可以比较下载前（old）后（new）的清单得到更新条目，显然new独占的条目就是更新项，但是你会发现有的条目是old独占的，但是new没有，目前我也只能给出猜测：这些old独占条目文件被修改了，导致MD5变更，作为“更新”内容了。反正结论是不需要管old独占的条目，只需要注意new独占条目即可。

目前的情况是：并不能下载具体的某一个文件，因为更新的文件都是打包分包下载的，也就是说你只能先下载更新的patch包，然后再把包解压得到具体资产文件。



#### patchlist（获取APK Version CDN）

观察到一个请求，获取patchlist


























返回了json格式的内容

```json
{
    "game_config_apk": {
        "apk_version": "2.3.2",
        "apk_url": "https://xonecn-game-apk.shziyi.com/xonecn/apk/1030_shziyi_9001_21430_offcialweb_MbqEpU11bb_514b1ce0842ebae19ab2809798b62f5f.apk"
    },
    "game_config_audit": 0,
    "game_config_patch": {
        "id": 500043,
        "clientid": 1030,
        "region": 3,
        "channel": 0,
        "role": 1,
        "mode": 0,
        "extra": {
            "hotfix_version": "2.3.48",
            "scene_version": "1.0.0",
            "cdn_url": "https://xonecn-hotupdatecdn.shziyi.com,https://xonecn-hotupdatecdn-backup.shziyi.com"
        }
    },
    ...
}
```

得到了apk链接`https://xonecn-game-apk.shziyi.com/xonecn/apk/1030_shziyi_9001_21430_offcialweb_MbqEpU11bb_514b1ce0842ebae19ab2809798b62f5f.apk` 

游戏版本号 `game_config_patch > extra > hotfix_version > 2.3.48`

cdn链接`https://xonecn-hotupdatecdn.shziyi.com` 或者 `https://xonecn-hotupdatecdn-backup.shziyi.com`

#### patch（获取补丁内容）

观测到一个`res_releases.json`，但是内容只有版本号。

```nginx
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/latest/res_releases.json
{
  "Releases": [
    {
      "Version": 0
    },
    #......
    {
      "Version": 48
    }
  ],
  "Merges": [
    {
      "Version": 48
    }
  ]
}
```

这里请求的URL里面`2.3`应该是大版本号，因为`"apk_version": "2.3.2", "hotfix_version": "2.3.48"`的大版本号都是2.3。同时最后的版本号48也就是`2.3.48`的后面这个小版本号48。

![image-20260113233508400](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601132335495.webp)

然后就开始获取patch了

```nginx
#请求 32_35.patch.txt
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/32_35.patch.txt
#得到
{
  "FileCount": 211,
  "Version": 35,
  "Filename": "32_35.patch",
  "FileMd5": "cb12adea9e43cfb57d9339ab2639479b",
  "FileSize": 222914346
}
#35_40.txt
#40_45.txt
#45_48.txt

#开始下载 32_35.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/32_35.patch
#35_40.patch
#40_45.patch
#45_48.patch
```

可以推测出是从32下载到48，每5个版本为一个分块（左开右闭区间）

![image-20260113234035433](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601132340526.webp)

为什么是32开始？

fs路径下面有一个`res_version.json`，内容是

```nginx
{"Version":32}
```

这个文件也不是通过热更新下载的，而是在APK里面。

可以断定，这个就是当前版本号，更新逻辑就是从当前版本号的一直下载到最终版本号48。

下载完之后不出所料`res_version.json`内容变更为

```nginx
{"Version":48}
```

下载的是.patch文件，且所有patch都下载完后就会进行解压操作。实测直接用解压软件就可以打开

![image-20260113234907307](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601132349405.webp)

然后发现这里还有一个`res_manifest`，并且比本地的大一点，猜测应该是下载完一个patch包之后就会把新增条目添加到这个清单里面。

实测情况是，分块大小为5应该只是上界大小，实际上可以分配1/2/3/4/5块

比如：

```nginx
#https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/0_1.patch.txt
#https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/0_2.patch.txt
#https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/0_3.patch.txt
#https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/0_4.patch.txt
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/patches/0_5.patch.txt
```

所以全patch链接为

```nginx
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/0_5.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/5_10.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/10_15.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/15_20.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/20_25.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/25_30.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/30_35.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/35_40.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/40_45.patch
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/{VERSION}/patches/45_48.patch
```

需要注意的参数就是游戏本体`VERSION`以及最近资产版本号`48`

最后统计的得到所有Patch的大小仅有3G不到，实际游戏本体有12.5G的资产文件，也就是意味着还有其他基础资源并不是通过patch的形式下载的。

```nginx
[TOTAL] FileCount = 5232
[TOTAL] FileSize  = 2886.83 MB
```



#### Base

使用游戏登录界面的资源检测功能，会自动重新下载所有资源。观察到下面这个请求：

```nginx
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/base/res_base_2fa6c34b69685932f51dc1830f53f770
```

这里下载的`res_base_2fa6c34b69685932f51dc1830f53f770`后缀是32位hash，与Manifest中的16位不同。

下载完发现是一个压缩文件，可以用解压软件直接打开，里面有assets目录以及wwise目录。而assets目录下的正是Manifest中记载的文件，都可以搜索到对应的hash。

![image-20260114115528959](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601141155079.webp)

经过计算验证，可以确定这个32位的hash就是该文件的MD5。

在APK里面，找到了一些base相关的json文件。但是都是二进制的，应该是加密了，需要逆向处理逻辑。

![image-20260114155653178](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601141556294.webp)

lite这里应该是轻量下载模式的资源，会少很多内容，具体是哪些我也不清楚。

`res_audio_package.json`是音频（BNK）资源

`res_media.json`是视频(MP4)资源

#### audio （获取音频资源）

所有条目都在APK内的`res_audio_package.json`，没加密，拼接方式：

```c#
https://xonecn-hotupdatecdn.shziyi.com/release-cn/android/tags/major/2.3/audio/0/wwise/Chinese/skill_aimiliya.bnk
```

每个角色有`skill`和`vo`两种，对应技能和语音。

四种语言

```nginx
Chinese
Japanese
English
Korean
```

下载完是BNK文件，需要转换

[Yuxiao0815/bnk-wem2ogg: 一个批量把bnk(或wem)文件转为ogg的工具](https://github.com/Yuxiao0815/bnk-wem2ogg)


































































































































#### 总结

1. 构造请求获取`patchlist`，得到APK链接、游戏本体Version（比如2.3.48，取前两位2.3）

3. 构造URL获取`res_releases.json`，得到最新的资产版本AssetVersion （48），最大分块为5，依次拼凑出所有的patch链接

ALL  = APK静态资产 + Base（base + classify）+ Audio + Patch

小版本更新 Patch

大版本更新 APK静态资产 + Base

2026.1.15 

游戏提示下载15.9G，根据计算大致统计Base-(base5.5G+ classify4G) + Audio-4.8G +  Patch-2.8G  =  17.1G

还有一点是MP4文件，没什么可看的，然后就没什么东西了。

2026.2.16

更新1.31-2.08
