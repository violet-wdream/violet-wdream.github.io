# 聞姬起舞（How To Raise A Harem）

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

包名com.fknzj.qooapp

产品展示。顶级，比千娇百媚略逊一筹，动作有点少。

![image-20251123194454348](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231944554.webp)

![image-20251123194619671](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231946898.webp)

![image-20251123194115509](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231941741.webp)

![image-20251123194219056](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231942296.webp)



### 资源获取

游戏app

[[下載\] 聞姬起舞 | QooApp專享版 - QooApp 遊戲庫](https://apps.qoo-app.com/app/19618)

网传资源

【后缀改zip解压】链接：[百度网盘 请输入提取码](https://pan.baidu.com/s/1w1t3WVcmT14vgbNBM4alnA)提取码：y5vx

### 路径

APK包里找到yoo目录，处理方式和千娇百媚一样。

如果你安装了游戏忘了保存APK可以在模拟器里面找

```bash
adb devices
adb root
adb shell
pm path com.fknzj.qooapp
```

![](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511241330778.webp)

![image-20251124133007964](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511241330039.webp)

如果你下载了最新版本的APK，那么所有的资源都在APK里面，然后后续更新的资源就在 存储 - 包路径

![image-20251124134308162](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511241343223.webp)



### 导出

处理后导出结构如下

![image-20251123175323004](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231753090.webp)

把这两个目录导入AS然后导出即可，Live2D可以用Mod版AS一键导出。Spine筛选文件类型然后导出。

主要就是3个部分M开头的部分（是R开头的部分的预览图），R开头的部分，R开头含有Bare的部分。
