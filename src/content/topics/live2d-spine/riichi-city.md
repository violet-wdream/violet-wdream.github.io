# 麻雀一番街（Riichi City）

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

还行，放上战果。

![image-20251108001014115](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511080010258.webp)

![image-20251107235615598](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511072356762.webp)

模拟器Qoo搜索下载，总共5G左右。

### 路径

![image-20251107215822594](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511072158685.webp)

### 解密



筛选出TextAsset和Texture2D。

`assets/rawres/effect/ugui/spine/summertittle/`

`assets/rawres/effect/ugui/spine/`

`assets/rawres/effect/ugui/skillspine/`

![image-20251107220412991](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511072204071.webp)

注意到这里的skel文件是json格式的，所以导出后需要添加json后缀。

去除后缀.asset，然后给无后缀文件添加.json后缀即可得到完整spine结构。

如果显示没脸，说明你没有切换表情，默认表情是没有脸的。这默认参数设计的挺脑残…

![image-20251107235014284](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511072350416.webp)



### 抓包

[RequestVersion.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/RiichiCity/RequestVersion.py)

```json
{"ApkSize":0,"code":0,"data":{"AliHotUpdateUrl":"https://happywoods-android1.oss-cn-hangzhou.aliyuncs.com/android/20260209003","ApkSize":0,"ApkUrl":"https://play.google.com/store/apps/details?id=com.riichicity.happywoods","Country":"CN","DownApkUrl":"https://happywoods-dev.oss-cn-shenzhen.aliyuncs.com/apks/official_prod_2.2.2_245.apk","ForbidDomain":[],"HotUpdateUrl":"https://happywoods-android1.oss-cn-hangzhou.aliyuncs.com/android/20260209003","IsDefaultDomain":false,"MainlandDomain":"cn2aws.riichimj.com","MinVersion":"86097","Version":"2.2.2"},"message":"ok"}
```

通过`AliHotUpdateUrl` 拼接得到`spine_version.txt`

```
https://happywoods-android1.oss-cn-hangzhou.aliyuncs.com/android/20260209003/spine_version.txt
```

 拼接得到`spine_res_bundle_data.dat`

```
https://happywoods-android1.oss-cn-hangzhou.aliyuncs.com/android/20260209003/spine_res_bundle_data.dat
```

这个dat可以直接丢到AS里面。
