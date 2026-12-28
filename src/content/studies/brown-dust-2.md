# 棕色尘埃2（BrownDust2 / BrownDust II）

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

[棕色尘埃2wiki官网_棕色尘埃2图鉴|GameKee](https://www.gamekee.com/zsca2/)

质量这一块能跟碧蓝航线难分伯仲了，

成果展示

这个皮肤真有意思。

![image-20251108200031914](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511082000039.png)

![image-20251108200602631](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511082006791.png)

### 下载

PC版下载链接：https://wwhu.lanzoub.com/igPFS33th1sh 密码：g3xp

mod[棕色尘埃2wiki官网_棕色尘埃2图鉴|GameKee](https://www.gamekee.com/zsca2/640938.html)

1. [BD2 - Google Drive](https://drive.google.com/drive/u/0/folders/1ybrNl7THNOadofffzOohyNW5wtRFeWlK)
2. [MEGA](https://mega.nz/folder/oJd0VIoJ#ENvJrQ8DOEtxuQEAKEcfzA)
3. https://drive.google.com/drive/folders/126YU2mEPsrPe3kJqC4Adyzcik0iUuqv7
4. https://gofile.io/d/pewjqd



这个游戏只能安装在根目录，有点脑残

基础资源里没有spine模型，所以只能全额下载热更新资源。

也就10G，不是很大。登录要梯子，下载不用梯子。

![image-20251108153919869](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511081539042.png)

### 路径

`D:\Neowiz\Browndust2\Browndust2_10000001\BrownDust II_Data\Addressable`

文件是散的，然后内容是经典的`data`和`info`，所以什么都看不出来。



### 解密

现在的版本号被隐藏了。

![image-20251108183849838](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511081838903.png)

需要用AS指定版本号`2022.2.17f1`，然后选择普通模式即可，没有特别的加密。

`Options > Specify Unity Version > 2022.2.17f1`

导入资源后筛选`TextAsset` `Texture2D` 然后搜索`cutscene` 按名称排序，找到第一个小写的

![image-20251108192547608](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511081925853.png)

然后一直往下找到最后一个，把这一段全部导出（导出分组直接不分类，因为按照文件名称，容器名称分类会导致一个容器下放了好几个不同角色的模型）

![image-20251108192621825](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511081926931.png)

最后导出是散的，然后我们用脚本分类，先批量删除.asset后缀。

[.Scripts/DelFileSuf(.asset).bat at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/DelFileSuf(.asset).bat)

根据atlas文件的名称（因为有的skel是json形式的，所以不用skel来命名）来命名目录，然后同前缀的文件放到这个名称目录下

[.Scripts/Sort/SortAtlas&Skel&png(Any).py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/Sort/SortAtlas%26Skel%26png(Any).py)

2025.11.8 最后分类成了127个模型。

![image-20251108194923782](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511081949870.png)



### 新增更新器

本地资产清单，无hash只有纯资产名称。

`D:\Neowiz\Browndust2\Browndust2_10000001\BrownDust II_Data\StreamingAssets\aa\catalog.json`

解出来的spine文件名称为`cutscene_char`为前缀，数字串结尾。但是资产文件并不是直接这样命名的。

看到这里的cdn和宏可以推测把宏转换为具体信息后，就是确切的URL

`  "{BDNetwork.CdnInfo.Info}\\StandaloneWindows64\\{BDNetwork.CdnInfo.Resolution}\\{BDNetwork.CdnInfo.Version}\\common-bgmalbum_1_assets_all.bundle",`

#### 获取最新的catalog

估计要request一个服务器地址，然后会返回一个包含这些信息的字段。

论坛上的实例地址

`https://cdn.bd2.pmang.cloud/ServerData/iOS/HD/20240813174906/catalog_alpha.json`

`https://cdn.bd2.pmang.cloud/ServerData/iOS/HD/20240813174906/`

`https://cdn.bd2.pmang.cloud/ServerData/Android/HD/20240813170548/`

可以得知

1. {BDNetwork.CdnInfo.Info} - `cdn.bd2.pmang.cloud/ServerData`
2. StandaloneWindows64对应平台win，可以替换为iOS/Android
3. {BDNetwork.CdnInfo.Resolution} - HD ，默认都是高清
4. {BDNetwork.CdnInfo.Version} - 版本号，这个会不停变化，所以还是需要获取服务器地址。

所以win平台的catalog为`https://cdn.bd2.pmang.cloud/ServerData/StandaloneWindows64/HD/{BDNetwork.CdnInfo.Version}/catalog_alpha.json`

2025-12-16版本号获取`20251215155852`

#### 拼接资产URL

只需要读取catalog里`{BDNetwork.CdnInfo.Info}`开头的值，然后取出末尾文件名，拼接BaseURL`https://cdn.bd2.pmang.cloud/ServerData/StandaloneWindows64/HD/20251215155852/`

比如  "{BDNetwork.CdnInfo.Info}\\StandaloneWindows64\\{BDNetwork.CdnInfo.Resolution}\\{BDNetwork.CdnInfo.Version}\\common-char-cutsceneillust-group1_assets_all_c7854fd177817217aeebc09818bd2ead.bundle",

对应URLhttps://cdn.bd2.pmang.cloud/ServerData/StandaloneWindows64/HD/20251215155852/common-char-cutsceneillust-group1_assets_all_c7854fd177817217aeebc09818bd2ead.bundle

接下来就是批量执行这样的操作了，输出到一个txt里面然后用下载器执行下载。

过滤出关键词`skeleton`对应Spine文件，文件被打包在了一起。

过滤出关键词`idcardbgcutscene`对应预览图。
