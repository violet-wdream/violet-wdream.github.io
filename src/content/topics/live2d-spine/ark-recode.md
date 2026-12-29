# 星陨计划（Ark Re:Code）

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

产品展示。经典黄二油，质量不必多说，就是3a大作有点多，也算是erolab的经典了。如果人物是透明/缺失的，需要在左侧切换皮肤，因为默认皮肤的缺的。

![image-20251202214521219](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512022145425.png)

![image-20251202214432539](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512022144714.png)

![image-20251202211910359](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512022119567.png)

![image-20251202211829207](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512022118345.png)

![image-20251202211558655](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512022115824.png)

![image-20251118203314680](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511182033888.png)

### 资源获取

[星隕計畫 Ark Re:Code](https://www.ero-labs.com/zh/game/ark-re-code)

本体erolab找一下就有，头牌。

#### 下载器（热更资源）

二油资源下载器（见文章开头）下载找到如下路径，就hero和cg两个包，这里下载的是热更资源。

![image-20251116113445009](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202511161134141.png)

erolab的有些游戏都是不会一次把热更资源全部下载完，需要你浏览内容才会下载，所以用资源清单下载更直接。

不过这个游戏有点特殊，CG是完整的，路径为：

`.\ArkRecode\Ark ReCode\ArkReCode_ER`

#### APK路径（静态资源）

APK里有一部分静态资源，不过看起来像是缺的，其余部分有待考究

![image-20251202181505478](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202512021815550.png)

PC版本类似

`.\Ark ReCode\Ark ReCode_Data\StreamingAssets\aa\WindowsPlayer\firstbundlegroup_assets_assets\game`

### 导出

没有加密，导入AS搜索`Assets/Game/CG/`筛选`TextAsset` `Texture2D`。

但是人物只有初始的人物，需要浏览下载其他人物来下载对应资源，或者用下载器。

### 更新下载器

脚本

[.Scripts/ArkRecode at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/tree/main/ArkRecode)

使用说明

[violet-wdream/.Scripts: Personal AssetUnpack Script](https://github.com/violet-wdream/.Scripts?tab=readme-ov-file#arkrecode)
