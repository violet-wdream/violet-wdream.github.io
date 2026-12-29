# 千嬌百妹（Girls Love Dance / 妹妃色舞）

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

包名com.alluringgirl.qooapp

产品展示。夯中夯，全是精品

![image-20251123160133054](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231601346.webp)

![image-20251123160516280](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231605522.webp)

![image-20251123160705746](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231607026.webp)

### 资源获取

目前只有Qoo能下载[[下載\] 千嬌百妹 | 台版 - QooApp 遊戲庫](https://apps.qoo-app.com/app/140987)

先将模拟器/手机的语言修改为繁体中文（台湾）

![image-20251123105633449](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231056503.webp)

需要额外下载内容

![image-20251123161756983](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231617079.webp)

点击右下角“职务”

![image-20251123105902367](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231059523.webp)

![image-20251123105934669](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231059836.webp)

下载完后点击R18版本重启游戏。

R18版本和R15版本略有不同。

### 路径

这个游戏用的是yooasset框架管理资源

Spine资源都在热更资源里面，APK里面没什么东西

![image-20251123110300465](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511231103525.webp)

需要把这个yoo目录复制下来

### 处理YooAsset

实际上你不处理也可以，直接全部导入AS，省略以下步骤。。。

处理后会更好筛选一点。

使用脚本处理[Script/YooAsset/Extract.py at master · PackageInstaller/Script](https://github.com/PackageInstaller/Script/blob/master/YooAsset/Extract.py)

```python
python Extract.py yoo
```

会自动提取文件，然后生成文件清单。

packageEx包里的文件可以直接用AS提取，这里是R18的资源。

处理完之后defaultPackage包里面的文件还不能直接用AS提取，前64个字节被处理过了，找到defaultPackage包里面的role目录，这里是R15的资源。









### 导出

AS筛选一下导出即可。

Rags - 大破

Tryst - 约会

Spine - 造型/角色， 不规则

很多角色原皮没有，皮肤基本全了。
