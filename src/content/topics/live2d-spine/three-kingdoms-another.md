# 三国another（幻想名将录 / 三国志アナザー～星将の願い～）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [x] Cocos
  - [ ] LayaAir

- 标记
  - [ ] TODO
  - [ ] 停更
  - [x] 关服

---

赏析环节。给个7.5分，还是挺好看的。第一次处理cocos引擎游戏，真是一路折腾🤯🤯🤯，感觉收获颇丰。



<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601182156623.webp" alt="image-20260118215653483" style="zoom: 67%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601182147237.webp" alt="image-20260118214756071" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601182136231.webp" alt="image-20260118213610034" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601181232250.webp" alt="image-20260118123247069" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601181228721.webp" alt="image-20260118122757462" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601181229708.webp" alt="image-20260118122911544" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601181230021.webp" alt="image-20260118123043984" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601181231199.webp" alt="image-20260118123152014" style="zoom:50%;" />

### 游戏资源

依旧来自Qoo[[Download\] 三国志アナザー 星将の願い - QooApp Game Store](https://apps.qqaoop.com/en/app/23343)

[【公式】三国志アナザー～星将の願い～（三国another） (@another3594) / X](https://x.com/another3594)

官网半天找不到，大概也是半截入土了。

2026-1-22

我们做了一个艰难的决定，mamba out🤣🤣🤣

![image-20260124133644069](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601241336196.webp)

### 资产路径

#### APK

都在APK里面，这里忘记看了，所以安装了。应该也是APK里面有分块APK，找到下面这个。

![image-20260117113506697](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601171135783.webp)

在以下这个路径里面

![image-20260117170405787](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601171704896.webp)

这里的native就是所有的资源文件，import和 index.jsc 没什么用。

config.json很重要，是用来还原文件名的。这里先解压出来。

#### 热更资源

还剩下很多热更资源是要你登录游戏后才会下载，而且是后台下载，不会提示你。你进游戏后随便点几下出去，你会发现游戏体积大了1.5G左右。

在下面这个位置。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601181458666.webp" alt="image-20260118145852589" style="zoom:50%;" />





### 总结

1. APK资源：Qoo下载APK，解压找到`split_install_time_assets.apk`，再解压找到 `assets > assets > resources `这个目录保存`native`文件夹和`config.json` （configAPK），native应该有400+MB。
2. Cache资源：在上文提到路径，保存remote目录和`cacheList.json`。将文件按照大小排序，保存最大的那个json`17686595437760.json` （configCommon 4528 KB），然后按照文件类型排序，取出其中的atsc atlas bin文件，json以及其他类型的不要，保存到`cache`目录。
3. native和cache目录统一放在`Res`目录下

形成以下工作目录结构

```python
.
├─ ERRORRes
├─ Res
│  └─ native
│  └─ cache
├─ SortedRes
├─ cacheList.json
├─ configAPK.json
└─ configCommon.json
```

先分类，再处理。分别使用以下两个脚本来分类和还原。具体使用方法看注释或者问AI

1. 分类：把脚本里面的输入目录改为工作目录，同时修改这三个json的路径

   [.Scripts/SanGuoAnother/SortFiles.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Games/SanGuoAnother/SortFiles.py)

2. 还原：分类完毕后，把还原脚本里的输入路径改为你想要还原的部分（比如`.\SortedRes\spines\beauty\spine`），不建议全部还原，因为文件太多了，astcenc处理速度有点慢。

   [.Scripts/SanGuoAnother/Astc2Png (SanGuoAnother).py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Games/SanGuoAnother/Astc2Png%20(SanGuoAnother).py)

部分文件无法分类放在了ERRORRes，需要手动处理。我看了下都是些乱七八糟的玩意，无伤大雅。

总共172个，有个模型缺了atals，应该是这个`nvzhulihui_pifu2`，其他的该有的都有了。

<img src="https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202601182204500.webp" alt="nv_2" style="zoom:50%;" />
