# 锚点降临（Anchor Panic）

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

草台班子，PC版下不了。

下载官服，没有和谐。模拟器上直接搜就行，反正注意不要下到渠道服。

mumu模拟器下载的是过时的版本，然后会跳转到TapTap下载。。。服了，这里用Qoo下载的。

热更新资源只有5G，比我料想的少得多，还不错。

有一部分的立绘还是挺可以的，比较符合审美。另一部分就比较潦草了。

![image-20251107184257398](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511071842622.png)

![image-20251107172909000](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511071729189.png)

### Spine路径

#### 静态资源（只需要下一次）

可能是某些基础角色的展示，这个部分基本不会再更新了。

打开apk安装包（后缀改成rar）

在这个路径，排序一下找到spine关键字就能找到目标文件。

![image-20251101120204610](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511011202758.png)

#### 热更新资源（后续可能会更新）

后续游戏的新角色应该会放在这里。

![image-20251101110306391](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511011103461.png)

这个路径下的文件就是资源文件。

安装游戏然后开始下载，看下这个路径有没有spine关键字文件

搜索`spine`得到目标文件

![image-20251101110330618](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511011103672.png)

#### 合并资源

把这两个部分放一起

2025.11.1 有115个文件k文件资源





### 批量处理

过滤选择`TextAsset` `Texture2D`导出

把所有文件的`.asset` `.prefab`后缀都删除

[.Scripts/DelFileSuf(.prefab).bat at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/DelFileSuf(.prefab).bat)

[.Scripts/DelFileSuf(.asset).bat at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/DelFileSuf(.asset).bat)

后无后缀的文件就是骨骼文件，不过是json格式的，所以需要添加`.json`后缀

[.Scripts/AddFileSuf(.json).py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/AddFileSuf(.json).py)

![image-20251101111157476](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511011111857.png)

![image-20251101112701301](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511011127595.png)
