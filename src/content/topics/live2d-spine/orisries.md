# 万源圣魔录（Orisries）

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
  - [ ] 关服

---

成品展示。还算可以吧。

![image-20251206144003863](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512061440137.webp)

![image-20251206144123694](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512061441913.webp)

### 路径

mumu模拟器路径

![image-20251206134908811](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512061349950.webp)









一键导出Live2D （路径`Assets/ResourcesBuild/avgfg_R18/`）

搜索 `Assets/ResourcesBuild/spinechar/` 和 `Assets/ResourcesBuild/avgcg`，导出后用 [merge_alpha.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/Png/merge_alpha.py) 合并 Alpha 通道。

把 `TARGET_DIR` 指向素材副本。脚本会覆盖同名 PNG，合并成功后删除 Alpha 图和非 PNG 原图。
