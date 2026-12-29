# 起源少女（Zgirls3）

- 模型类型
  - [x] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [x] Cocos
  - [ ] LayaAir

- 标记
  - [ ] TODO
  - [ ] 停更
  - [x] 关服

---

`unzip` -> `cocos2d::PkJson::getFileData` -> `cocos2d::FileUtils::getStringFromFile` -> ` cocos2d::PkJson::init`

`cocos2d::PkJson::moveToNextFile`

![image-20260325105212044](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202603251052191.webp)

校验`PK!`头, 文件尾也是`PK!`

得到`data.bin` 结构

```c#
Magic 3B // "PK!"
uint16 fileCount; // big-endian
    file_1
    [name_len: 2B] // big-endian 00 29大端读取是41, 也就是36+5 (uuid36 + ".json"(5))
    [name: name_len B]
    [flag: 1B]
    [size: 3B] // 体积/解压后体积 big-endian
    [(optional) extra_size: 3B] // flag判断 压缩体积 big-endian
    [data: size or extra_size B] // 需要先检测头, 如果是`1F 8B 08`则需要gzip解压
    file_2
      ...
    file_3
      ...
    file_fileCount
      ...
Magic 3B // "PK!"
```

| moc3                      | _1(初始服装) | _2(外出服装) | _3(沙滩泳装) | _4(学园制服) | _5(婚纱) | _6(睡衣/家居服) |
| :------------------------ | :----------- | :----------- | :----------- | :----------- | :------- | :-------------- |
| G1_(戴假猫耳)             | √            |              | √            | √            | √        |                 |
| G4_(金色卷短发)           | √            |              | √            | √            |          | √               |
| G5_(白毛 异色瞳 蓝粉色环) | √            |              | √            | √            |          | √               |
| G9_(武器 红色太刀 单马尾) | √            |              | √            | √            |          | √               |
| G15_(粉毛)                | √            |              | √            |              |          | √               |
| G22_(黄紫毛)              | √            |              | √            | √            | √        | √               |
| G23_(蓝色长发)            | √            | √            |              |              | √        |                 |
| G24_(金长发)              | √            |              |              | √            | √        |                 |
| G25_(短发半遮面)          | √            | √            |              |              | √        |                 |

目前只能人工分类，自动分类并不可靠。

[ZGirls_data_bin.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/ZGirls3/ZGirls_data_bin.py)

[ZGirls_Live2D.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/ZGirls3/ZGirls_Live2D.py)

[ZGirls_Spine.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/ZGirls3/ZGirls_Spine.py)

[Pkm2png_Etcpack.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/Pkm2png_Etcpack.py)
