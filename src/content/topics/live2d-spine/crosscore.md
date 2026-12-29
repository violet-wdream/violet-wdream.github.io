# 交错战线（CrossCore）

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

成品展示。太极八荒了，可以给到夯。有几张图脸有点崩。

![image-20251114203828381](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511142038565.webp)

![202512031223719.png (1456×794)](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512031223719.webp)

白巧克力

![image-20251203122438970](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512031224156.webp)

![image-20251203120218283](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512031202499.webp)

黑巧克力

![image-20251203120140592](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512031201780.webp)

![image-20251203120052937](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512031201142.webp)

[下载交错战线 2.5.0针对于Android | Uptodown.com](https://cross-core.cn.uptodown.com/android/dw)

反和谐：游戏包名 > files > internation_close.txt 删除  重新启动游戏后自动下载新的资源。

### 静态资源

APK里面找packs，最大的目录。

啥都没有，就一个kv的Spine模型。skel是json格式的。

### 热更资源

![image-20251114194731607](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511141947721.webp)

直接选择带spine的资源导入AS

![image-20251114195925155](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511141959223.webp)

或者把全部资产导入后搜索`assets/res/prefabs/spine`筛选贴图和文本资源

`assets/res/textures/uis/icons/roleskinmall`预览图

### 解密



筛选textasset texture2D即可

导出后prefab后缀换成json

### 抓包

```python
https://cdn.megagamelog.com/cross/release/android/curr_1/Custom/1673628590
https://cdn.megagamelog.com/cross/release/android/curr_1/ver.bytes
```

和谐版本资源是`curr`把`_1`删除即可。

1. 解析`ver.bytes` 得到资源清单。
2. 拼接baseURL`https://cdn.megagamelog.com/cross/release/android/curr_1/Custom/`

bytes的内容大概就是一张表，每个条目就是 未知串A 32位MD5 未知串B 一个资源索引。

![image-20260119102311051](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601191023133.webp)

其实24行就可以读到

![image-20260119104136139](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202601191041209.webp)

应该是这几项

```python
name version size sizeB isEncypt path FileMD5 FileSize downloadPriority
```
