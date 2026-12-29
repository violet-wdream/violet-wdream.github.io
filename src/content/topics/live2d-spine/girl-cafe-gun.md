# 双生视界（Girl Cafe Gun）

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
  - [x] 关服

---

7.0分，游戏里可玩性应该还可以，纯看立绘就没那么显眼了。

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601232115205.webp" alt="image-20260123211549973" style="zoom:50%;" />

![image-20260123213427089](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601232134211.webp)

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601232141320.webp" alt="image-20260123214103145" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601232222074.webp" alt="image-20260123222210788" style="zoom:50%;" />

![image-20260123222317421](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601232223632.webp)



### 资源

Github上现成的模型。应该是日服的，只有一部分。

[Live2d-model/少女咖啡枪 girls cafe gun at master · Eikanya/Live2d-model](https://github.com/Eikanya/Live2d-model/tree/master/%E5%B0%91%E5%A5%B3%E5%92%96%E5%95%A1%E6%9E%AA%20girls%20cafe%20gun)

还得是贴吧，找遗产就看贴吧[谁能分享份关服时的数据包【双生视界吧】_百度贴吧](https://tieba.baidu.com/p/9599456574?pid=151869573488&cid=0#151869573488)

[数据包（包括安装包）](https://pan.baidu.com/share/init?surl=F6DHGN9vFi9NPV0TtQbCrQ&pwd=naxy)

[APK](https://pan.baidu.com/s/1QQsOYspVHuM56sAeHSz_XQ#list/path=%2F)

这里选择处理B服（官服）的资源。



游戏里的服饰对应的就是l2d，装扮是Spine。部分明显有和谐，自行找mod替换贴图。

`cardbig`是卡面，模型预览图

`l2d`是Live2D模型

`2dAnimation` 里是 Spine 模型。用 [ReplaceFilesExt.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ReplaceFilesExt.py) 把 `.asset` 改成 `.json`。将 `INPUT_PATH` 指向 `2dAnimation`，设置 `SrcEXT=".asset"`，`DstEXT=".json"`。

先用 `DRY_RUN=True` 预览，确认后改为 `False`。重名时脚本会删除较小的文件，大小相同则删除源文件。

其他的没什么用。

### 解密

global-metadata应该是加壳了，没法用il2cppdumper直接处理。







反正就是正常使用AS导出Live2d模型后，再批量处理一下moc3文件就行了。

这里导出模型会有warnings，不用管。总共有39个角色， 然后每个角色有快10套衣服，每个衣服都单独做了个模型，不知道为什么不做成exp或者motion。共计340个模型。

导出模型后会导出多余动作，就是同一个动作会有两个文件，这里不介意的可以不管。

下面的脚本都只要更改一下输入目录，然后按顺序执行即可。





可选，删除多余motion

[.Scripts/GirlCafeGun2/DelOtherMotionsFile.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Games/GirlCafeGun2/DelOtherMotionsFile.py)

可选，更改model3配置 （如果没删除motion 就不用管这个）

[ProcessModel3ByMotion3.py](https://github.com/violet-wdream/.Scripts/blob/main/Live2DFileConvert/model3/ProcessModel3ByMotion3.py)
