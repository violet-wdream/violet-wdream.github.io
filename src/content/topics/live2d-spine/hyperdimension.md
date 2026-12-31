# 超次元女友（超次元彼女: 神姫放置の幻想楽園 / Super Dimension Girlfriend: Idle Fantasy Paradise of Kamihime）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [x] Cocos
  - [ ] LayaAir

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

---

https://apps.qoo-app.com/cn/app/11256

需要合并APK bundleRes hotRes 三个部分的资源

```json
cocos2d::FileUtils::s_decodeBuff = gameex;
void *__fastcall gameex(_QWORD *a1, _BYTE *dest_1)
size_t __fastcall gamedc(const void *src, size_t n, __int128 *a3, size_t *a4)
```



其中hotRes下的`protector.dat ` 解密后 大小会变成7MB

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202603011719702.webp" alt="image-20260301171934509" style="zoom:50%;" />

其中的内容为以下格式 `物理文件名 相对路径/虚拟文件名`，也就是文件名的还原表。

[SortByProtector.py](https://github.com/violet-wdream/.Scripts/blob/main/Games/SuperDimensionGF/SortByProtector.py)

```json
1.atlas	6a85f4b6-02b9-c286-bf32-74c1835e7617/4bd42639-eeb2-72d1-2370-e69badf28083/3c6a7c80-015a-c1ba-2169-ba570a5e07e1/8ff56a66-4d8c-8ffb-9aea-5df4aeb143d6/47319e0f-e53a-0ab2-2707-b07766c443fc/8d7f802f-32fb-2bcc-836e-3226e4c0a7ef
1.json	6a85f4b6-02b9-c286-bf32-74c1835e7617/4bd42639-eeb2-72d1-2370-e69badf28083/3c6a7c80-015a-c1ba-2169-ba570a5e07e1/8ff56a66-4d8c-8ffb-9aea-5df4aeb143d6/47319e0f-e53a-0ab2-2707-b07766c443fc/f5fb22ca-6ae2-500e-d21b-bf3d6f222c0e
```

### 抓包



或者通过文件版`hot_res_ver.txt` 获取版本号，我也不知道怎么获得这个文件。

```json
http://kanojo-jp-cdncf.y2sgames.com/kanojo-jp/1.0.1624/hot_file_list.dat
http://kanojo-jp-cdncf.y2sgames.com/kanojo-jp/1.0.1624/protector.dat
```

获取热更资源清单`hot_file_list.dat` 以及 `protector.dat` 分类表，需要解密后使用。

对于每一行 package名称 | 压缩前大小 | MD5 |  -1 | 压缩后大小 | 相对路径/文件名

```json
0000154e-2527-2a4e-4803-4cbbb5e109e3	137987	5b3a3efa7ff1edb48175c3e539af1857	-1	137570	3cc2118c-8c7a-f67e-aa85-563ba61829dd/6a85f4b6-02b9-c286-bf32-74c1835e7617/47319e0f-e53a-0ab2-2707-b07766c443fc/9904f5b8-3418-7b6c-8142-6506624a975f
```

通过拼接`http://kanojo-jp-cdncf.y2sgames.com/kanojo-jp/1.0.1624/`下载package

```c
http://kanojo-jp-cdncf.y2sgames.com/kanojo-jp/1.0.1624/0000154e-2527-2a4e-4803-4cbbb5e109e3
```

下载后是一个压缩包，需要解压。



所以可以反向筛选出package下载对应Spine资源

1. 通过protector筛选关键词`spine` `hbj` `avg` `sj` 获取对应相对路径表
2. 通过hot_file_listt 查找相对路径，获取对应的package表
3. 通过package表下载资源
4. 解压，通过protector再还原文件名
