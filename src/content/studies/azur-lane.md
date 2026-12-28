# 碧蓝航线（Azur Lane）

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

这么多游戏看下来还是碧蓝航线nb，角色一个比一个扫，文件放的位置清晰明了，角色文件命名简单，还是独立文件，没有加密。

味大，无需多言，二油Goat！

b服版本最高，模拟器搜索b服下载，和谐的皮肤后缀是hx，有单独的文件。所以不需要进行反和谐操作。

参考[AL 逆向解包：live2d, spine 动态立绘，背景图_live2dhub-CSDN博客](https://blog.csdn.net/dilvx/article/details/144655909)

### Spine路径

#### 立绘复原

好麻烦wc，拉倒吧。。。

模型被分尸了，分散在了四个文件夹里面，需要获取这四个文件夹的内容

```bash
/Android/data/com.bilibili.azurlane/files/AssetBundles
  - char/
  - painting/
  - paintingface/
  - dependencies
```

1.石块拼接

[azurlane-doujin/AzurLanePaintingExtract-v1.0: 一个简单的碧蓝航线立绘还原的工具](https://github.com/azurlane-doujin/AzurLanePaintingExtract-v1.0)

2.然后使用下面这个工具接着处理。

[Deficuet/AzurLanePaintingAnalysis-Kt: 通过分析AssetBundle自动计算并将多张立绘和差分表情组合成一个完整的立绘图片](https://github.com/Deficuet/AzurLanePaintingAnalysis-Kt)



#### Spine

```bash
/Android/data/com.bilibili.azurlane/files/AssetBundles/spinepainting/
```

按名字排序，不难发现应该是不带后缀的文件是unity相关的文件，带后缀res的是spine模型的相关文件。

![image-20251031213058640](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202510312130707.png)

这个1000kB以下的文件都可以删除，都是跟角色无关的spine或者其他配置文件。

spine的版本是`3.8.99`

![image-20251031213359568](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202510312133616.png)

导出来的文本文件都带`.asset`，可以用批处理脚本删除这个后缀。

### Live2D路径

模拟器文件夹路径

![image-20251029164709609](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202510291647756.png)

将文件放入AssetBundler处理，选择导出Live2D model即可。



### 自用处理（非必要）

模型json处理脚本(特定格式化model3.json文件，可以使用OML2D预览)

[.Scripts/Live2DFileConvert/ProcessModel3(ForAzurLane).py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Live2DFileConvert/ProcessModel3(ForAzurLane).py)



### URL获取

参考[AXiX-official/AzurLaneAssetBundlesDownloader: AzurLaneAssetBundlesDownloader,手游碧蓝航线的AssetBundles资源下载器](https://github.com/AXiX-official/AzurLaneAssetBundlesDownloader/tree/master)

本地清单

![image-20260113195915166](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601131959266.png)

远程清单，用脚本获取

[GetHashCSV](https://github.com/violet-wdream/.Scripts/blob/main/Games/Azurlane/GetHashCSV.py)

根据版本更新，这些哈希值都会改变，需要即时获取。值得一提的是以前的也可以用。

```python
APK URL: https://pkg.biligame.com/games/blhx_9.6.11_0814_1_20250819_110937_2a0c3.apk
Hash files: {'az': '$azhash$9$6$431$9039afcdda91dba8', 
             'cv': '$cvhash$1272$173461a2427c8613', 
             'l2d': '$l2dhash$1337$3897396067834295', 
             'pic': '$pichash$1201$b2fa6e317482e25f', 
             'bgm': '$bgmhash$1201$b2fa6e317482e25f', 
             'painting': '$paintinghash$1428$84e19a0b1737a37e', 
             'manga': '$mangahash$1215$7a60f90b9ca6d501', 
             'cipher': '$cipherhash$1206$5df397233956c99e', 
             'dorm': '$dormhash$1379$eee1654fd047dcd6', 
             'map': '$maphash$154$002e8f60d0f0cc69'}
```

拼接URL`l2d` `painting`，其他的同理

```nginx
https://line3-patch-blhx.bilibiligame.net/android/hash/$l2dhash$1337$3897396067834295
https://line3-patch-blhx.bilibiligame.net/android/hash/$l2dhash$1342$16f09ca3bf0dc5a1
https://line3-patch-blhx.bilibiligame.net/android/hash/$l2dhash$1354$0f510c8134efe70a

https://line3-patch-blhx.bilibiligame.net/android/hash/$paintinghash$1428$84e19a0b1737a37e

https://line3-patch-blhx.bilibiligame.net/android/hash/$azhash$9$6$523$3880170b84276e2f
```



（可选）下载完后对清单进行排序，排序规则是文件名的字典序

[ProcessHashCSV](https://github.com/violet-wdream/.Scripts/blob/main/Games/Azurlane/ProcessHashCSV.py)



清单每一行内容是`filename,size,MD5`

拼接URL得到完整的下载地址。

```nginx
https://line3-patch-blhx.bilibiligame.net/android/resource/{MD5}
```

比如表里的一个条目`live2d/aidang_2,3187125,abc6fc849aee90ce0e40bee3edbf6536`

拼接为以下URL，就是模型aidang_2的资源文件了。

```nginx
https://line3-patch-blhx.bilibiligame.net/android/resource/abc6fc849aee90ce0e40bee3edbf6536
```



然后每次更新了就找对应的角色就行，不好看的就懒得下了。

![image-20260219231851393](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202602192318507.png)

![image-20260219231814110](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202602192318234.png)

2026-2-8 测试下载 高雄 皮肤，测试成功。
