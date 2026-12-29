# 樱境物语（Cherry Tale）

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

产品展示，夯

如果没有脸或者缺少了部位，需要在皮肤这一栏选择一个脸/部位。

![image-20251130104421862](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511301044006.webp)

黑丝做的还是挺细节的，拉远了能看到摩尔纹。

![image-20251130105027553](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511301050681.webp)

![image-20251130105443633](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511301054752.webp)

![image-20251130110929318](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511301109473.webp)

![image-20251130111754652](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511301117771.webp)

![image-20251130111914794](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511301119963.webp)

### 资源获取

[櫻境物語](https://www.ero-labs.com/zh/game/cherry-tale)



最后应该是这两个目录，不过都是散的文件，需要分类。

![image-20251118204228362](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511182042409.webp)

















### 新增更新器

2025.11.28更新了PC版

资源并不在常规的游戏目录下面，而是在appdata这里。

![image-20251201121804937](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512011218018.webp)

一直往下翻可以找到下载清单`index_save.txt`是json格式的URL列表

根据考证，游戏的资源需要在游玩时下载，或者使用这个清单用专门的下载器下载。

下载器[violet-wdream/CherryTale_AssetDecDL](https://github.com/violet-wdream/CherryTale_AssetDecDL)

双击下载器启动，点击下载选择一个index.txt来作为资源清单下载。

增量下载

1. 当上一次存档的index_save.txt保存为`index-time.txt`（index-2024.6.3.txt 或者其他形式）

2. 将当前版本的index_save.tx也保存下来（index-2025.12.1.txt）

3. 使用CatalogJsonDiff.py获取更新条目

   ```python
   python CatalogJsonDiff.py index-2024.6.3.txt index-2025.12.1.txt
   ```

   执行后会在当前目录下生成更新条目（index.update-20251202_155905.txt）。

4. 使用下载器下载这个更新条目（自动下载到Asset目录下面）

5. 下载失败的条目会存到404.log里面，使用TryDownLoadError.py重试下载，会输出到errorAsset目录下

   ```python
   python TryDownLoadError.py 404.log #可以指定文件，默认使用404.log
   python TryDownLoadError.py
   ```

6. 注意重试下载后的资源是未解密的，需要手动解密
