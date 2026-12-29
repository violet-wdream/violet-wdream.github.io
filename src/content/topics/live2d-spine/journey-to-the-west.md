# 西游：笔绘西行（Journey Renewed: Fate Fantasy）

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

成品展示。动作不多，但还是挺有一番风味，符合印象的国风色彩。可以给到一个夯

158003这张被和谐了，加了俩布料..直接盖在扔子part上面没法处理。

![158003](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601101150600.webp)

扫完一 蜘蛛精

![154002](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601101152198.webp)



![154003](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601101156503.webp)

### 资源获取

包名com.cyou.xxygb

来自官网[《西游：笔绘西行》官方网站](https://xy.changyou.com/index.shtml)

不知道有没有和谐，目测没有。

#### 静态资源

打开APK，assets路径下找到bundles即可，文件均为.u2d格式。

#### 热更资源

![image-20260109181507112](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601091815183.webp)

注意 要手机号登录然后实名认证，然后下载剩余内容。否则后续有的角色缺失。

![image-20260110003505692](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202601100035904.webp)

下载完后把热更资源的bundles和APK里头的bundles合并一下。

### 路径



Previews`assets/ui/i-icon/herochiji/texture`

Spine`assets/objects/spine/hero_live/`筛选图片和文本资产导出贴图和纹理集。

注意这里的Spine路径里面只有贴图和纹理集，没有骨架，因为骨架经过处理作为了u2d文件，需要另做处理。

对任一模型路径进行查看，根据这三个动作不难判断下面这两个bytes文件就是骨架。处理后的MD5值就是名称。

![image-20260109170128033](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601091701137.webp)

搜索一下哈希值果然发现了文件，可以判断其他模型也一样。

![image-20260109170302087](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601091703146.webp)

![image-20260109170616436](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601091706859.webp)

所以只需要搜索`_aniinfo`按照容器排序导出所有info文件即可。

![image-20260109171039854](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601091710943.webp)

热更资源同理

### 获取skel文件

使用脚本直接处理即可，需要修改三个路径，分别是aniinfo文件路径，bundles文件路径，输出路径

小技巧：如果你之前输出的aniinfo文件是按照容器路径，这里的输出路径就可以直接填写这个路径，因为会给生成的skel文件添加父级目录，然后就自动和图片、纹理集自动放在一个目录下了。

[.Scripts/XiYou/MergeSkel(XiYou).py at main · violet-wdream/.Scripts](https://github.com/violet-wdream/.Scripts/blob/main/Games/XiYouBiHuiXiXing/MergeSkel(XiYou).py)

有几个缺少了对应文件。手动排查了一下确实没有

```
跳过 155002: 缺少 .u2d 数据碎片 - 女的 有动作，只有一个u2d文件
跳过 15800302: 缺少 .u2d 数据碎片 - 女的 有动作，两个u2d文件都没有
跳过 159102: 缺少 .u2d 数据碎片 - 男的
```

有预览图的就一定有对应的spine，不知道为什么缺失了文件。

破案了，要手机号登录然后实名认证，然后让你下载剩余内容。下载完所有资源后重新按照之前的思路处理就没什么问题了。

![image-20260110003505692](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202601100035904.webp)

模型命名的槽点也很多，1开头的基本都是角色（有两个敌人），2或者3开头的应该就是敌人。

158502和15850201是完全一样的内容。155402和15540201也是完全一样的内容就是多了个背景。

_1结尾的基本可以确定是前缀的动态背景，单独做了一个文件。

大致的规律就是4位数角色名+02/03/…（编号）+ 01
