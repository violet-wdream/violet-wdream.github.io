# 伊甸园的骄傲（Red: Pride of Eden / Pride of Eden）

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

鉴赏环节。8.5分

![image-20260128170821826](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281708002.png)

![image-20260128171410085](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281714187.png)

![image-20260128170939563](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281709700.png)

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601272339528.png" alt="image-20260127233936202" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281652892.png" alt="image-20260128165237776" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281657745.png" alt="image-20260128165742599" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281658102.png" alt="image-20260128165857008" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281702475.png" alt="image-20260128170208333" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281703320.png" alt="image-20260128170358165" style="zoom:50%;" />

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281706435.png" alt="image-20260128170606255" style="zoom:50%;" />



### 游戏资源 

来自qingliu的备份，之前发出来的那个mega过期了。

[伊甸园的骄傲.zip - Google Drive](https://drive.google.com/file/d/1aDUtLA7pP6gPAm0TDk8U3zjyhcjLPtGZ/view)



### 路径

把这个目录保存下来

![image-20260125234225712](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601252342828.png)

还有obb文件，可以直接用解压缩软件打开

![image-20260127171706120](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601271717374.png)

保存assets目录

![image-20260127171753502](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601271717645.png)

### 导出

使用MOD版AS一键导出Live2D模型。

搜索`assets/artresources/abexport/textures/cardimg` 导出预览图。

纹理集和骨骼放的位置是乱的并不是和贴图放一起，但是命名是一致的，所以这里搜索文件名，分别搜索`CardShow`和`npc`，然后筛选`TextAsset`和`Texture2D`，不分类导出。



### 处理

分类，分类后会有无法归类的文件，因为命名过于抽象，比如背景图之类的，不过背景图只是后缀_bg，有兴趣自己弄一下。

[.Scripts/Sort/SortAtlas&Skel&png(Any) v1.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/Sort/SortAtlas%26Skel%26png(Any).py)

检测完整性

[.Scripts/SpineFileProcess/CheckSpineFiles.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/SpineFileProcess/CheckSpineFiles.py)

![image-20260128164027462](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/PNG/202601281640583.png)
