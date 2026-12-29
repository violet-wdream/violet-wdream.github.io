# 女神乐园（Goddess Paradise）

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

[女神楽園:ガーデス·パラダイス 公式サイト｜好評配信中](https://gadepara.asikagames.com/dmg/dmg_home#page1)

[(1) 【公式】女神楽園 ガーデス·パラダイス (@gadepara_jp) / X](https://x.com/gadepara_jp)

夯9.5，量大且管饱，立绘质量顶级，还是自家人懂xp这一块。

好经典的国产日本游戏。

还有意外发现，BXP_FHJ这个模型的插槽82 83可以关掉，甚至还做了物理效果。

148是裙子，不过底下就没什么细节了，只有色块。

![image-20260116214318832](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601162143009.webp)

J - cls

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170015792.webp" alt="image-20260117001527552" style="zoom:50%;" />

J_SH - jiao_yy jiao_110  jiao_108 jiao_107  jiao_106 jiao_105  jiao_104 jiao_103 jiao_102

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170032851.webp" alt="image-20260117003256627" style="zoom:50%;" />

Loki - dn_79 77 71 70 58

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170110600.webp" alt="image-20260117011035435" style="zoom:50%;" />

NWUTR 151 150

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170118797.webp" alt="image-20260117011816562" style="zoom:50%;" />

PSFNDC 108 107

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170954294.webp" alt="image-20260117095402054" style="zoom:50%;" />

WED 24 22 21

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601171002745.webp" alt="image-20260117100228579" style="zoom:50%;" />

YXSUTR 贴图里明显是有预留设计的，但是纹理集里面没有插槽。可以复制一份贴图然后PS处理一下，注意这里需要再复制一份atlas同时把对应记载的png名字替换。

![image-20260117111136963](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601171111167.webp)

ANBS 分辨率顶级，太戳我xp了，关键部位没有插槽，调不了。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601162338614.webp" alt="image-20260116233853371" style="zoom:50%;" />

DTGUR 107 23 关键部位没画，狱卒含金量不必多说

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601171122075.webp" alt="image-20260117112206883" style="zoom:50%;" />

BSD 构图神了，咬着的系带更是点睛之笔，夯爆了。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170006733.webp" alt="image-20260117000600537" style="zoom:50%;" />

BH - BH68 有细节但是层级有点问题，建议半透明。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170012513.webp" alt="image-20260117001206353" style="zoom:50%;" />

还有好多，不再列举了。

### 下载

来自Qoo[[Download\] Goddess Paradise - QooApp Game Store](https://apps.qqaoop.com/en/app/22962)

### 资源路径

都在APK里面，这APK里面有三个子APK，找到`split_assets_module.apk`，找到里面最大的文件夹就行，然后里面都是.ress这种文件，命名很乱。

后续更新应该在package里面，待定。

### Previews

导入MOD版AS，搜索`hero_`可以找到对应角色的预览图。但是这里每个角色有2~3个预览图（三种尺寸），如果不用MOD版AS，导出来会提示文件重复然后自动skip了，就只会导出一张图片。

![image-20260116203553456](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601162036577.webp)

这里全部选中然后导出，然后再保留同名图片里面size最大的就可以了，最后再把保留的这个文件重命名为规范名称即可，通常size最大的是全身预览图。

这里是处理脚本

[violet-wdream/.Scripts: Personal AssetUnpack Script](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/DeleteSameNamePNG.py)

少了hero_128，应该是官方失误了。



### Spine

对于spine而言几乎就没有简单的处理方式了，命名都是拼音首字母来的，没什么规律，而且容器路径也被混淆了。

筛选textAsset和Texture2D，然后自己慢慢筛吧。

有些spine是场景物品之类的，可以跳过，通常有一整段是spine模型混杂一些其他文件，把这一整段都导出来，然后最后再进行分类，这样轻松很多。

把 [sort_spine_by_name.py](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/Sort/sort_spine_by_name.py) 的 `INPUT_PATH` 设为导出目录，按 `.atlas` 文件名整理模型。如果找不到同名的 `.skel` 或 `.json`，或图集引用的 PNG 缺失、重名，脚本会跳过整组。



但是需要注意的是有很多模型有和谐版本（名称和原本一样），可以给出一些经验：先用肉眼排除一下和谐版png，atlas里面写了png的分辨率，同一套skel和atlas通常路径一样。

使用spine播放器打开：

1. 如果有骨骼但是是贴图混乱的或者出现大片紫色块，说明skel和atlas是匹配的，贴图错了；
2. 如果没有骨骼，说明skel和atlas不匹配；

### 抓包

```c
http://p33-jp-prd-main.jedi-games.com:9090/p33/main/checkver?func=checkver&platform=googleplay&channel=googleplay&os=android&ver=1.28.12&account=399697&original_ver=1.28.0.41161&deviceid=78a3c98b-527d-43a6-b7e5-9c4d6f5cd4d6
```

会得到BaseURL`http://p33-obt-cdn.jedi-games.com/hot_test/android/1.28.17.42182`

```json
{"is_censor":0,"force":1,"url_hotfix":"http://p33-obt-cdn.jedi-games.com/hot_test/android/1.28.17.42182","type":1,"ret_code":0,"newver":"1.28.17","md5":"42182"}
```

拼接。

```c
#资产清单
http://p33-obt-cdn.jedi-games.com/hot_test/android/1.28.17.42182/_files.txt
#更新内容
http://p33-obt-cdn.jedi-games.com/hot_test/android/1.28.17.42182/newExpansionPackageInfo.txt
```



2026.1.16 导出190个spine，去掉了小人/怪物/NPC等。
