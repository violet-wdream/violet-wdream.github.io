# 少年三国志2（Dynasty Scrolls / Dynasty Origins: Pioneer / YoungThreeKingdoms）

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
  - [ ] 关服

---

成品展示。spine版本是3.5.15，有点旧。卡面第一眼看还是挺精致的，但是分辨率有点差以及动作几乎就没有。可以给7.5分。



![1200090](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121644429.webp)



![210040](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601131755886.webp)

国服这里和谐了，俩大黑块。

![1100070](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601131759161.webp)



<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601221948949.webp" alt="image-20260122194844788" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601221950733.webp" alt="image-20260122195011610" style="zoom:50%;" />

### 资源获取

国服有和谐，反和谐方法未知。太赤石了，完全不建议下载国服，然后下完之后资源明显是不全的，只有新出的几个角色。

新马版：[[Download\] 少年三国志2新马版 - QooApp Game Store](https://apps.qoo-app.com/en/app/14612)

新马版目前下载有问题，真机、模拟器都容易下载失败。

**实测放着下载一直挂着，提示错误也别管，就一直下载，过一段时间就下好了。**

然后登录游戏，走新手引导后下载后续资源。

![image-20260125213519519](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601252135810.webp)



#### 静态资源

APK里面 assets > res > pic > knight_spine

预览图 assets > res > pic > knight_bust

APK里面的疑似都是清朝老片

![200003](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121655216.webp)

近现代，这个应该是上一次更新的角色，官号能找得到。

![1200160](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121655765.webp)



#### 热更资源

新马版经常下载失败，进度34%时实测根本没有下载任何内容。社区也有相关反馈。

经过反复尝试得知，应该是需要加速器，虽然可以裸连但是如果一旦超时就会自动删除所有以及下载文件重新下载，cnm神人啊。最后还是下完了，太不容易了。

国服和新马服都是这个路径，比较不常见的经典位置。

前两个都是预览图，最后一个就是spine了。

![image-20260112160347459](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121603543.webp)

国服这里资源并不完全。应该少了很多很多，甚至没有澡堂子的皮肤，还有貂蝉什么的都没见到。

新马服也在这里，不过应该挺全的，文件数量多了好几倍。

这个路径下还有个skeleton全是Q版小人

```js
-wing是翅膀
horse pet等等都是装饰物
-battle是小人
-b是澡堂子皮肤
-c是普通静态立绘
-d也是Q版小人
```

### png解密

参考[少年三国志2 - 讨论 - Live2DHub](https://live2dhub.com/t/topic/2779/6)

所有的png图片都被处理过了。











如果你玩的是新马服，到这就是结束了，毕竟没有和谐。



### 国服和谐处理（无批量方法，仅供参考。）

实测确实有和谐

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121653594.webp" alt="image-20260112165339303"  />

但是值得一提的是并没删除原来的素材，而是保留了，通过插槽也能看出。但是这个剩下的插槽开关并没有任何效果，猜测是atlas的问题。

![image-20260112165756346](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121657423.webp)

找到atlas中的相关信息。

```
aOp
  rotate: true
  xy: 1508, 1
  size: 154, 112
  orig: 154, 112
  offset: 0, 0
  index: -1
aOp2
  rotate: true
  xy: 1621, 1
  size: 154, 112
  orig: 154, 112
  offset: 0, 0
  index: -1
```

发现只有xy坐标（也就是在纹理图中的坐标）略有不同，其余一致。

把aop2的x y坐标替换为aop的即可

```
aOp
  rotate: true
  xy: 1508, 1
  size: 154, 112
  orig: 154, 112
  offset: 0, 0
  index: -1
aOp2
  rotate: true
  xy: 1508, 1
  size: 154, 112
  orig: 154, 112
  offset: 0, 0
  index: -1
```

成功搞定。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121716893.webp" alt="image-20260112171626752" style="zoom:50%;" />

但是其余模型的命名又不太一样，纯纯是海底捞针，太浪费力气了。

下面这个模型还少了第一张纹理图，私人游戏，不过说到底还是国服太脑残了。

![image-20260112170836827](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121708892.webp)

![image-20260112170942117](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121709180.webp)

虽然缺了张纹理图，但是从这里还是能看出确实是保留了原来的部件，但是没找到一致的处理方式来反和谐。

所以还是别玩国服了。

### 抓包

```json
https://version-asiangame2.gtarcade.com/opinfo?opGameId=2752&opId=2226&channel=0&md5=

https://cdn-wx-studio.gtarcade.com/product-2002003/cdn1/main/update/inner/1.6.75/10030_10675_android_0.zip
https://cdn-wx-studio.gtarcade.com/product-2002003/cdn1/main/update/inner/1.6.87/10681_10687_android_0.zip
https://cdn-wx-studio.gtarcade.com/product-2002003/cdn1/main/update/inner/1.6.75/10030_10675_android_1.zip
```
