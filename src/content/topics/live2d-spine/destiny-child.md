# 天命之子（Destiny Child）

- 模型类型
  - [x] Live2D
  - [ ] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [ ] Cocos
  - [ ] LayaAir
  - [x] Moderato

- 标记
  - [ ] TODO
  - [ ] 停更
  - [x] 关服

---

产品展示。金享泰的油腻师姐画风，早期初具雏形，并不是一眼沉沦的美感，而是一种独特的精致感，是颇有几丝古朴气息的老片质感，也算是独一档的存在。

美中不足的是很多模型只有待机动作，其他几个mtn点了压根没反应，但是可以确定动作本身是没有问题的，因为如果你把待机动作替换为其他动作是可以运作的。

经过一番考证，应该是L2DEX软件不行，模型没什么问题。

![image-20251125170907147](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251709295.webp)

![image-20251125164032117](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251640268.webp)

![image-20251125164307683](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251643915.webp)

![image-20251125201512929](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511252015118.webp)

![image-20251125201547763](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511252015993.webp)

### 资源

[github资源](https://github.com/Pelom777/DestinyChildLive2D/tree/master)

github上只能找到2022.7的资产，游戏更新截止到了2023.7，所以中间的部分是缺失了，建议下载网盘资源。

[网盘资源](https://pan.baidu.com/share/init?surl=Q9PnmgUcaRFRFmDKpdfKhg&pwd=uoho)

网盘的资源角色只有动作，几乎没有保留表情差分，github上的那个资源都有。

我下载了PC离线版本L2D资源，可以看到这里使用的是旧版的Live2D格式 SDK2

对应SDK3就是：

1. mtn是motions
2. dat是moc3文件
3. json是.model3.json文件

![image-20251125154941977](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251549040.webp)



### 路径

国际服有和谐，所以这里看官服也就是韩服的。

![image-20251125155022932](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251550985.webp)

目录名称可能的含义

c/sc/ig - character

m/sm - monster

v - 有的是角色，有的是不明物体。

xc/xm - doll character/doll monster

所以只需要导出c/sc/ig/v开头的目录即可

### 处理

以c000_01为例，以下称为name

![image-20251125154941977](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251549040.webp)

1. character.dat 名称修改为 name.moc (c000_01.moc)
2. MOC.name.json 名称修改为 name.model.json (c000_01.model.json)
3. MOC.name.json 内容中model键的值修改为对应moc文件名称 ( "model": "c000_01.moc", )

批量处理脚本，需要放在模型目录下

![image-20251125164548548](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251645599.webp)

[.Scripts/DestinyChild/ProcessDC.py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Games/DestinyChild/ProcessDC.py)



### 疑点

处理完之后，发现还有几个模型是mmd文件。MikuMikuDance [DOWNLOADS - Learn MikuMikuDance - MMD Tutorials - Free 3D Animation Software](https://learnmmd.com/downloads/)，但这个明显是2D的贴图。

在其他仓库里看到是med格式，但是从文件的内容来看，开头的签名是MMD。

`c028_01` `c028_02` `c052_00`

暂时不知道怎么用

![image-20251125170024560](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511251700611.webp)
