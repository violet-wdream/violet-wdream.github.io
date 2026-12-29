# 三国杀名将传（Three Kingdoms Kill: Heroes of the Three Kingdoms）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [x] Cocos
  - [ ] LayaAir

- 标记
  - [x] TODO
  - [ ] 停更
  - [ ] 关服

---

公式三国换皮放置游戏。Cocos引擎，Spine立绘。资源包是自定义格式，XXTEA



### 资源路径

APK

![image-20260206154939898](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602061549052.webp)

热更，这里的assets就是上面APK的32个package，下面的patch是更新部分，看起来是一个ttf文件。

![image-20260206160331924](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202602061603178.webp)

### package结构

查看`package.assets000`粗略可以看到一些明文的路径，`fight/scene/1.png`类似的，但是后面紧跟着的数据没有文件头也没有数据块信息。猜测是自定义的包格式。

`AppDelegate::applicationDidFinishLaunching`

物理存储分为了两个部分，跟上面的判断一致。

```json
FileStorage::setPackageFileName("package.assets");
FileStorage::setPatchFileName("patch.assets");
addStorageFileName("base",  "base.assets");
addStorageFileName("extra", "extra.assets");
```

这里的`base.assets / extra.assets` 是 逻辑路径，不是真实文件系统

接下来还是需要知道具体的package结构

`cocos2d::PackageFile::initialize`



`cocos2d::PackageFile::getFileData`
