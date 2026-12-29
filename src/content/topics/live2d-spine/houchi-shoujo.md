# 放置少女（Houchi Shoujo）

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

[【公式】放置少女🌸百花繚乱の萌姫たち🌸 (@houchishoujo) / X](https://x.com/houchishoujo)

二油资源下载器下载日服未加密资源即可，然后直接导入AS。国际服版本落后一点，一个月左右。

Spine

导出分类选择容器路径，筛选`TextAsset` `Texture2D`，搜索`assets/girlsgame/editor/resources/spine`

按名称排序，按需导出

Mod版本AS一键导出Live2D即可。

成果展示。老牌二油了，质量这一块。卡面无敌，就是动作少了点。

![image-20260112182042538](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601121820679.webp)

![image-20251113225920160](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511132259387.webp)

![image-20251113230328921](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511132303207.webp)



不建议自行解包，热更资源需要自行进入游戏后点击角色下载，而不是预先下载好，但是他这个并不是鉴权资源。

[Download 放置少女 - 百花繚乱の萌姫たち Latest Version 2.3.153 Android APK File](https://apkpure.com/放置少女-百花繚乱の萌姫たち/jp.glee.girl/download?utm_content=1008)

### 静态资源

有两层APK，在第二层的`base_asset`APK里面找到`abs` 目录。

### 热更新资源

如下路径。

![image-20251112120456191](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511121204294.webp)

合并一下两个资源。

后面发现了过完新手引导之后，在设置里面可以手动下载所有的额外资源。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602081628126.webp" alt="image-20260208162807933" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602081629127.webp" alt="image-20260208162906014" style="zoom:50%;" />



### 新增更新器



#### 获取版本号

请求 URL `https://fx-plat-fzsnweb.c4games.com/common/script/clientVersion?deviceId=&gameId=15&platform=webdesk&branch=webgl-release` 会返回一个JSON

```json
{"cs":278,"br":"webgl-release","ab":432,"serverVersion":1764986554,"force":0,"dp":false,"abm":"d2431abf8bc78065","noticeVersion":1764919682}
```

#### 获取清单

BaseURL https://sf-snh5.bytedgame.com/obj/youai-c10-cdn-sg/gdl_app_302906/game/webgl/webgl-release/Desktop/ 拼接键`br` 和`ab`的值

`webgl-release/abfiles432`，这里的ab值不是直接拼接而是添加在`abfiles`后面

 最后结果为 <https://sf-snh5.bytedgame.com/obj/youai-c10-cdn-sg/gdl_app_302906/game/webgl/webgl-release/Desktop/webgl-release/abfiles432>，请求后自动下载一个二进制文件`abfiles432`。

实际上是一个LZ4压缩后的文件，需要用LZ4解压，或者使用解压软件解也行。

#### 拼接下载URL

举例，解压后单行的内容，有4个item

```json
act_firework_finish.mp4|9|4354e91a55a5bb49|5275292
```

把第3个item拼接到第1个item前面构成完整名称。

BaseURL拼接`Arabic` 或`ChineseSimplified` 或`common`，我们要用的资产只需要用common即可。

https://sf-snh5.bytedgame.com/obj/youai-c10-cdn-sg/gdl_app_302906/game/webgl/webgl-release/Desktop/common/4354e91a55a5bb49act_firework_finish.mp4

使用比较器批量生成URL，下载器批量下载
