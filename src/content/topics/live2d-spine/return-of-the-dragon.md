# 归龙潮（Deep / Return of the Dragon）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [x] Unity
  - [ ] Cocos
  - [ ] LayaAir

- 标记
  - [x] TODO
  - [ ] 停更
  - [ ] 关服

---

质量也就是一般般吧，有几个角色还是挺好看的。



停服了，似了。。

移动端已经不支持注册用户了，所以如果你没有号，就不能用移动端解包。

PC端可以B服直接下载。

牛大了，40G，好消息是只需要下载20G。是先把分卷下载完再解压，所以必须全额下载。

![image-20251105111400963](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511051114357.webp)



### 路径

#### 静态资源

[APK](https://userplatform-download.kingsgroup.cn/official-website/pc-client-launcher/deep_cn.apk)下载官方的apk包，打开`assets > AssetBundle`这里有一部分的资源包。

解压出来0.98G左右。

![image-20251111130929734](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511111309866.webp)

#### 热更新资源

`.\GuiLongchaoBili\game\GuiLongchao_Data\StreamingAssets\Assetbundle`

文件很多，有15G左右。

![image-20251111152239927](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511111522038.webp)

合并静态资源和热更新资源（静态的移动到热更资源里面去）。有两个重复资源，保留热更包资源。合并后大约16G。





然后筛选`TextAsset` `Texture2D` 同时搜索`spine`即可，点击`Name` 两次就是按照名字排序（倒序），一路下滑找到`spine_role`开头的文件。

或者你搜索这个路径`ui/vfxs/spine/`然后全部导出来也可以。

![image-20251105160955950](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511051610260.webp)

导出选择“selected assets”导出

再往下面划，找到`spine_chishihong_character`为起点，

![image-20251105162528831](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511051625922.webp)

`spine_animal_maomi_01`为终点，全部选中后导出。

![image-20251105162618479](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511051626569.webp)

在往下划`node_spine`开头的这一段有两个模型。导出步骤同理。

![image-20251105163112205](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511051631285.webp)

再往下划，找到最后一部分模型，含有`gacha`关键词（是抽卡的意思，应该是卡池的动画），一路选中到最后一个资源。导出步骤同理。

![image-20251105163332368](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511051633467.webp)

导出来主要就是四个部分，

![image-20251105163705372](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511051637430.webp)

导出来的spine结构是：skel在根目录，而贴图和atlas单独放在了一个目录下

![image-20260129210849176](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601292108307.webp)

目前导出有点问题，有几个角色模型没找到。。疑似是更新包体原因

[关于包体内存优化与后续整包更新说明 - 归龙潮官方资讯 - TapTap 归龙潮论坛](https://www.taptap.cn/moment/674659636434962713)

1. 无常
2. 寒衣
3. 殭
4. 珠砂
5. 青龙元君

解包遇到了问题，然后这几个模型没解出来。

```
System.ArgumentOutOfRangeException: Specified argument was out of the range of valid values.
   at AssetStudio.LZ4.Decompress(ReadOnlySpan`1 cmp, Span`1 dec) in F:\Rider\Studio\AssetStudio\LZ4\LZ4.cs:line 38
   at AssetStudio.BundleFile.ReadBlocks(FileReader reader, Stream blocksStream) in F:\Rider\Studio\AssetStudio\BundleFile.cs:line 618
   at AssetStudio.BundleFile..ctor(FileReader reader, Game game) in F:\Rider\Studio\AssetStudio\BundleFile.cs:line 149
   at AssetStudio.AssetsManager.LoadBundleFile(FileReader reader, String originalPath, Int64 originalOffset, Boolean log) in F:\Rider\Studio\AssetStudio\AssetsManager.cs:line 268
```

目前收集到的信息就是，这个dab被单独解包了，需要把其他部分和它拼接起来成为一个完整的bundle包再解包。



但其他部分很顺利地通过AS解包了，不知道为什么。

目前正在尝试Fork一个版本的AS。。。2025.11.5未完待续。。
