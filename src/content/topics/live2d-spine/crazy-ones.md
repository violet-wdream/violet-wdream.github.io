# 奇点时代（Crazy Ones）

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

所有的模型绑定在了一个文件，还好这个文件比较小，每次更新按修改日期排序一下就知道哪个是新角色了。

国服，没外服，模拟器商店搜索下载

他这个更新不是碧蓝航线那个，按时间排序一下就知道哪个是新的了，所有的模型都绑定在了同一个文件。。。



### 路径

![image-20251029165540322](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510291655358.webp)

### 导出

直接搜`spine`或者按照文件大小排序（在模拟器里面排序也可以，不用全部下载）

![image-20251029172007601](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510291720639.webp)

筛选文件类型然后导出筛选的文件（根据后来的更新导出，我建议这里导出分类设置选择容器路径）

![image-20251029172448469](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510291724494.webp)

导出后会在两个文件夹中`TextAsset` 和 `Texure2D`，合并到一个文件夹

然后按名称排序即可

![image-20251029172700802](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202510291727838.webp)

有的模型被分尸了，由好几个spine模型共同组成，需要合并起来，暂时没有找到合适的合并方法。

目前只能取Live2DViewerEX市场找处理好的模型，解包Lpk文件。

还有比较nc的部分就是有的skel对应的atlas文件不对，需要查看skel的内容看一下里面的部件和atlas是不是一样的。

### 处理脚本

模型文件分类sh脚本，可以把一个模型的文件放到一个文件夹，但是有些模型背景图的命名不规则，不能分类，只能自行分辨。



<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511071119122.webp"/>

打开模型需要选择以上着色器（alpha预乘相关）
