# 第七史诗（Epic Seven）

- 模型类型
  - [ ] Live2D
  - [x] Spine
  - [ ] UnityAnim

- 游戏引擎
  - [ ] Unity
  - [ ] Cocos
  - [ ] LayaAir
  - [x] YUNA Engine

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

---

包名com.stove.epic7.google

### 资源

国服有和谐，自行反和谐[第七史诗和谐方法_第七史诗](https://www.bilibili.com/video/BV15RauzJE6J/?spm_id_from=333.337.search-card.all.click&vd_source=cc62639f8cba7649c1be3fdeff181bb1)

国际服[Epic Seven | Global - QooApp Game Store](https://apps.qoo-app.com/en/app/6830)

APK很小，应该没什么资源

这私人游戏会检测root，检测敏感文件/软件，你就是关了root也不行。



国服参考https://www.taptap.cn/moment/191523295995101515

国际服我也不清楚，我的magisk刚好坏了顺手卸载了，关闭root就可以了，需要用梯子登录然后才会下载资源。

### 解密



神了这b游戏，7G资源在一个包里面。









### scsp转换

[第七史诗(EpicSeven) Scsp3.8.99 解析 json骨骼](https://live2dhub.com/t/topic/5799/6)



```c
unsigned __int64 __fastcall spine::SkeletoneSCSPLoader::load
__int64 __fastcall spine::v3::SkeletonDataLoader::load
__int64 __fastcall sp_bin_stream::decode
```

`2.1.27 ` TODO

```c
uncompressed_size 4B | compressed_size 4B|
LZ4 compressed data:
    data_size(uint32) 4B | string_size(uint32) 4B | 
    binary_data | (data_size)B
        SCSP Magic 4B | Version(uint32) 4B |
        HeaderSize 4B (min(headerSize, 88))
        Header (HeaderSize)B 
        	6*float32:  weight, height, minX, minY, maxX, maxY
             7*uint32: bones ? ? ? ? ? ?
             ...
        data (data_size - HeaderSize)B
    string_pool | (string_size)B 
```



`3.8.99`  

```c
uncompressed_size 4B | compressed_size 4B|
LZ4 compressed data:
    data_size(uint32) 4B | string_size(uint32) 4B | 
    binary_data | (data_size)B
        SCSP Magic 4B | Version(uint32) 4B |
        data (data_size - 8)B
    string_pool | (string_size)B 
```

npc 1332 1370 1383

c 1153_s01

<img src="https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202603201406811.webp" alt="image-20260320140615487"  />

![image-20260320141700111](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202603201417279.webp)

```c
lz4::uncompress
    ↓
SkeletonDataV3::load
    ↓
sp_bin_stream::decode
    ↓
读取 header
    ↓
loadBoneData
    ↓
loadIkConstraints
    ↓
loadSlots
    ↓
loadTransformConstraints
    ↓
loadPathConstraints
    ↓
loadSkins
    ↓
loadEvents
    ↓
loadAnimations
```



1. E7 Ripper: get spine files (png, scsp, atlas)
2. atlas : .sct -> .png
3. scsp -> json



### 抓包

```c
http://dqssupdate.zlongame.com/DQSS/online/update/media_1369/_media_pre_1369_9a8cf3992e034ff57649d0fb6809a4cd.pcarch
http://dqssupdate.zlongame.com/DQSS/online/update/res_1376/_res2_1373_9d7dfe3100e6639543ec7d5d9e367d13.pcarch
http://dqssupdate.zlongame.com/DQSS/online/update/text_1373/_text_zhs_1373_b64db5582537bd768a6880b0c7cf8522.pcarch
```

<img src="https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202603021213283.webp" alt="image-20260302121335189" style="zoom:50%;" />
