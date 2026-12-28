# 奥奇传说网页版（Legend of Aoqi）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [ ] Cocos
  - [ ] LayaAir
  - [x] Flash

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

---

鉴赏环节。8.0分。

这个应该是新出的皮肤，7060

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601301954592.png" alt="image-20260130195235868" style="zoom:50%;" />

时间过的真快😩，十年老兵，难凉热血

![image-20260130170114763](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601301701900.png)

现在已经变成邵g传说了。碍于这个web端的性能，分辨率属实可惜，不过也有可能是webp的问题，但是我比对了一下png和webp的两个版本，几乎看不出任何区别。

7114

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601301954873.png" alt="image-20260130195414677" style="zoom:50%;" />

这不是我们碧蓝航线的圣路易斯吗，下次记得标明出处🥵

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601301958750.png" alt="image-20260130195829531" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601302000002.png" alt="image-20260130200039830" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601301950614.png" alt="image-20260130195034338" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601301951710.png" alt="image-20260130195105517" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601302005769.png" alt="image-20260130200503560" style="zoom:50%;" />

![image-20260130220749205](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601302207356.png)

万物起源

<img src="https://aoqi.100bt.com/h5/peticon/background/peticon2858.webp" alt="img" style="zoom:50%;" />

<img src="https://aoqi.100bt.com/h5/peticon/background/peticon6367003.webp" alt="img" style="zoom:50%;" />

### 获取清单

参考[网页动画应该如何提取呢（已解决） - 讨论 - Live2DHub](https://live2dhub.com/t/topic/4008/2)

现在只获取到了90kb版本https://aoqi.100bt.com/h5/version.json，没什么用

之前有3621kb的，来自隔壁。[GamesArchive/AoQiChuanShuo/File/version~202510101760026048.json at main · violet-wdream/GamesArchive](https://github.com/violet-wdream/GamesArchive/blob/main/AoQiChuanShuo/File/version~202510101760026048.json)

**根据batman提供的信息，目标变得很明确了。**

**需要把当前时间转为UNIX时间戳，然后获取version，之前考虑过是不是这个Stamp的问题，但是实测这个Stamp好像可有可无，然后就删了。**

**不过得到了个更加优雅的方式来获取Spine的ID，确实没注意到这么个东西。**

**`https://aoqi.100bt.com/h5/config/pet/petspineicon.json`**

从马后炮的角度来看，中间的部分其实也是有缝隙的，只探测两边是不合理的。

```C
VERSION
https://aoqi.100bt.com/h5/version.json
BASE-URL
https: //aoqi.100bt.com/h5/
海报
https://aoqi.100bt.com/h5/peticon/background/peticon6657.webp
静态立绘
https://aoqi.100bt.com/h5/peticon/static/peticon6657.webp
Spine立绘
https://aoqi.100bt.com/h5/peticon/spine/peticon6657.mix
```

下面的留作纪念吧。

> 不过好在命名比较整齐，然后数据范围相当可观，可以暴力破解获取，实际上序号大致是递增的（且递增步数最大为110，这里取150作为阈值），所以可以先测试一下1 ~ MIN - 1 的序号是否存在资源，这里检测测试了下左侧的区间1 ~ MIN - 1应该是没东西的。只需要测一下右边的区间就行。
>
> 接下来检测MAX + 1 ~ MAX + 150 的序号是否存在资源，如果存在一个资源序号为MAX1 > MAX，这里就可以更新MAX为MAX1然后继续探索，直到连续150个序号没有资源就停止。
>
> 随着游戏后续更新，序号的递增步长可能会超过150，所以可能需要动态更新这个阈值。
>
> 可供参考的数据：
>
> 1. 2025-10-10 获取的最大序号是6657 
> 2. 2026-1-30 获取的最大序号是 7114 
>

### 处理

[直接通过`petspineicon.json`的ID拼接URL得到所有 output.txt](https://github.com/violet-wdream/.Scripts/blob/main/Games/AoQiChuanShuo/GetResListNew.py)

### 下载

可用Aria2c下载。

```c
aria2c -i output.txt -d output
```

或者

[DownLoader](https://github.com/violet-wdream/.Scripts/blob/main/DownLoad/UrlsDownLoader.py)

### 解压mix文件

[MIX文件处理](https://github.com/violet-wdream/.Scripts/blob/main/Games/AoQiChuanShuo/MixFileProcess.py)

### 检测完整性 （可选）

[检测Spine文件的完整性](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/CheckSpineFiles.py)

### 总结

1. 直接通过`petspineicon.json`的ID拼接URL得到所有 output.txt
4. 批量下载mix
5. 解压mix
6. 校验完整性

修正了ID获取方式，总数1705， [GamesArchive/AoQiChuanShuo/File/Spine at main · violet-wdream/GamesArchive ](https://github.com/violet-wdream/GamesArchive/tree/main/AoQiChuanShuo/File/Spine)仅供参考，有很多重复的但是ID不同，其实没什么参考价值。

### 抓包

查询版本

```c
https://cc2dhotupdate.100bt.com/manifest/aqsy/version_v4.manifest?p=0&c1=2&v=8.0.2207&vc=1010&pn=com.baitian.aqcs.aqcssy.bt&c2=140004&__cdn_asset_version__=1771674152.00696
```

得到version

```json
{
  "version": "8.0.2213",
  "loginUrl": "https://service-gf-pjaqm.100bt.com",
  "loginUrlBak": "https://bak-service-gf-pjaqm.100bt.com",
  "zoneId": 1,
  "force": 0,
  "review": false
}
```

`tv=8.0.2213`

```c
https://cc2dhotupdate.100bt.com/manifest/aqsy/project_v4.manifest?p=0&c1=2&v=8.0.2207&vc=1010&pn=com.baitian.aqcs.aqcssy.bt&c2=140004&tv=8.0.2213
```

得到path 以及 packageUrl，可以把`v=8.0.2207` 设为 `v=0.0.0`获取全部包

```json
{
  "appUrl": "http://aqsy.100bt.com/?sy0717",
  "assets": [
    {
      "md5": "1e81578b1cda3927666ff1f7e92cba7e",
      "path": "simplify/0/s_8.0.2209_8.0.2212.zip",
      "size": 205063188,
      "ver": 2209
    },
    {
      "md5": "662c8067ce6748724a8e8454a3c1d3ad",
      "path": "simplify/0/s_8.0.2210_8.0.2211.zip",
      "size": 318659,
      "ver": 2210
    },
    {
      "md5": "3e0cc00cc71fa59dbdbb6a5ea9f5556d",
      "path": "simplify/0/s_8.0.2211_8.0.2212.zip",
      "size": 9178453,
      "ver": 2211
    },
    {
      "md5": "d6e2708cfc89a7380cdd4858e8f4e023",
      "path": "simplify/0/s_8.0.2212_8.0.2213.zip",
      "size": 20267633,
      "ver": 2212
    },
    {
      "md5": "1584961d6c566f708035758a637081a1",
      "path": "h_0_8.0.2213_2213.zip",
      "size": 58471222,
      "ver": 2213
    }
  ],
  "packageUrl": "http://static.cc2dhotupdate.100bt.com/aqsy",
  "packageUrl_backup": "http://static-cc2dhotupdate-bak.100bt.com/aqsy",
  "remoteManifestUrl": "http://cc2dhotupdate.100bt.com/manifest/aqsy/project.manifest",
  "remoteVersionUrl": "http://cc2dhotupdate.100bt.com/manifest/aqsy/version.manifest",
  "searchPaths": [
    "src",
    "res"
  ],
  "version": "8.0.2213",
  "versionName": "8.0.2213"
}
```

`packageUrl` 拼接 `path`

```c
http://static.cc2dhotupdate.100bt.com/aqsy/simplify/0/s_8.0.2209_8.0.2212.zip
```
