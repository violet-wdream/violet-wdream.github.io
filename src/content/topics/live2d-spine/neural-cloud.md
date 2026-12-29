# 少女前线:云图计划（Neural Cloud / Project Neural Cloud）

- 模型类型
  - [x] Live2D
  - [ ] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [x] Unity
  - [ ] Cocos
  - [ ] LayaAir

- 标记
  - [ ] TODO
  - [x] 停更
  - [ ] 关服

---

皮肤质量还是挺顶级的，就是游戏死的有点早。羽中太会了

成果展示，可惜了这么好皮肤啊，可以给到一个夯

![image-20251110152426077](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511101524353.webp)

![image-20251110115529578](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511101155913.webp)

[《云图计划》-少前系列Roguelike策略手游](https://42lab.sunborngame.com/)

官网搜下载APK。安装包里啥都没有，需要热更新下载。

模拟器安装然后启动，更新资源。

byd 有 22 个包要下载，10G。

### 路径

找到这个路径，然后一直往下面翻，当你能看到z开头的目录时，说明Live2D的资源已经下齐了，剩下的资源不用下了。因为我之前之下了一个包，然后只有n开头的目录，我猜测是顺序下载的。

![image-20251110105312996](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511101053093.webp)



### 解密

直接用Mod版AS导出所有的L2D模型即可，之前是UnityCN加密需要密钥的，现在就是直接FakeHeader了（Mod版本AS可以直接识别FakeHeader，所以不用处理）。

导出后有180个模型。更新截止到3周年的后的 桑格玛皮肤，也就是B站官号最后更新的皮肤。
