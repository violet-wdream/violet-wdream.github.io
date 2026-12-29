# 道友请留步（道友請留步）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [x] Cocos
  - [ ] LayaAir

- 标记
  - [x] TODO
  - [ ] 停更
  - [ ] 关服

---

### 资源路径

1. APK `/assets/ires/`
2. `/data/user/0/com.woobest.blqyd/files/upd/`



### 分析

对于Cocos而言，不同于常规的 `uuid36` ，这里的文件名是由数字以及小写字母组成的32位的字符串，合理怀疑是某一种哈希值，128bits通常是MD5，如果猜想成立，那么一定可以找到一个映射表来还原这些哈希值。

按照往常的经验，按照文件大小排序，对于需要找的映射表/图片/skel/moc而言，体积通常是比较大的。

前几个文件没什么规律直接跳过了，但是后面找到了下面这个。`IDAT`是png的数据块，但是这里头部字节并不是预期的`\x89PNG`，应该是被加密过了。

![image-20260707142615570](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607071426640.webp)

如果不是巧合，在文件的尾部应该还能找到`IEND`，实际上也确实如此。

![image-20260707143032943](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607071430991.webp)

所以接下来先对文件进行解密，再考虑后续的分类问题。





















































### 分类

虽然通过解密过程基本上可以确定这个32位字符串是MD5，但是还没有证实这一点。

























mlist经过了zlib压缩，同时头部4B是解压后大小（LE读取u32，2505933/1024/1024 = 2.38 MB）。

但是处理完之后，看了下是个校验表，以及一些pak文件信息，很可惜并不是我们要的还原表。

游戏目录下，还有个`localfile.db`，是一个标准的sqlite数据库，用Datagrip打开

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607022028610.webp" alt="image-20260702202847394" style="zoom:50%;" />

![image-20260702182813243](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607021828318.webp)



对比一下可以得到`mlist`的结构是

![image-20260702184104990](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607021841078.webp)

```
(number) filename CRC size (version)
```

同时注意到还有一些名称带有`upd`的pak

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607071522270.webp" alt="image-20260707152201089" style="zoom: 50%;" />



游戏的资源是以pak的形式下载再进行解压（zip）分发，通过统计mlist中

`upd_{n}.pak` 的总大小  8580.74 MB，共1053个pak （截至2026-7-3）

也就是这个游戏的所有数据大小在9G左右，看了下实际只有400MB左右。根据分析，需要手动点击相应资源才会进行下载，可以通过拼接URL来直接进行下载。

```c
https://resdy.jzyx.com/v8/pak/upd_1.pak
```



```c
https://resdy.jzyx.com/v8/manifest
-> 1135073	51324	/2025062402/
https://resdy.jzyx.com/v8/manifest_new
-> 1361582	63483	/2026070302/	/pak/
https://resdy.jzyx.com/v8/2026070302/mlist
```



所有的文件都没有拓展名，为了简化工作量，可以通过头部的签名或者特征来确定一部分文件类型，比如png jpg之类的，这样就可以批量生成拓展名，然后再特别考虑剩下的特定格式文件。



屏蔽词字典。

1. `4908ccd73fd69af71c6f51153d5daffb` 

2. `22271d6cf63aacf42b41036b893cfdf1`

   

`ff46fd2c5a406d1c00e758663a37c251` 是一个多块zlib压缩拼接的数据块（每个块都是zlib头）。可以单独拆分解压，但是解压后内容未知。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202607062312388.webp" alt="image-20260706231206159" style="zoom: 80%;" />





`5fb3ffbe6a0ecfa290f72b0347f7cda7` 是一个树形文件路径表，可以通过这里的路径计算MD5，建立MD5 -> filename 的索引，但是只有png文件的名称，没有其他类型的文件。

在jsc中发现skel以及atlas的命名规则

```c
sken = sp.SkeletonAnimation.create("common_sken_res/sanjiedy.json", "common_sken_res/sanjiedy.atlas");

obj.addInit(function () {
    if (param.show_spine) {
        obj.ndFigure.removeAllChildren();
        let name = param.show_spine,
        sken = sp.SkeletonAnimation.create(name + ".json", name + ".atlas");
        obj.ndFigure.addChild(sken, 1, "");
        sken.setAnimation(0, "idle", false);
    }
});

node = sp.SkeletonAnimation.create(ccbName, ccbName.replace(".skel.bytes",".atlas.txt"));
```

在路径表中找到对应png为，路径及命名规律一致

```c
common_sken_res/sanjiedy.png,03058240,7a6f2716a8b49250c96be79fb85116a8
```

计算skel和atlas的名称MD5，确实能够找到相应的文件

总结出两种命名规则：

1. 如果spine版本是`3.6.39`，对应的骨骼是json格式，拓展名是.skel.bytes / .atlas.txt 
2. 如果spine版本是`2.1.25`，对应骨骼是二进制skel形式，拓展名是 .json / .atlas

所以分类过程是：

pathlist 里面只有 png 的路径，但是对于spine而言，可以通过上面的规则扩充骨骼和atlas的路径，然后就可以得到一个 MD5 -> path 的字典对文件进行还原。



24f1f42b3655f8ceb9a3f69728ec665f

606cd0a30345eef12f2a401fc9a11cfc



**References**
