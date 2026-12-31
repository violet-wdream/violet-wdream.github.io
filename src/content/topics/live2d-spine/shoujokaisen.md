# 少女回战（Shoujo Kaisen / 少女廻戦）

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

[【公式】少女廻戦 (@shoujokaisen) / X](https://x.com/shoujokaisen)

成果展示。无需多言，神

![image-20251110224356460](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511102243657.webp)

![image-20251110224609852](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511102246030.webp)

这张神中神，浙大毕无需多言

![image-20251129193412498](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511291934722.webp)

这张挺有创意的

![image-20251129193635069](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511291936227.webp)

神

![image-20251129193841688](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511291938855.webp)

![image-20251205155012751](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202512051550962.webp)

![image-20251205155154536](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512051551684.webp)

![image-20251205155256713](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202512051552883.webp)



下载日服[Download 少女廻戦 4周年限定夏日水着パーティー開催 Latest Version 1.0.136 Android APK File](https://apkpure.com/少女廻戦-時空恋姫の万華境界へ/com.onemt.and.shoujokaisen/download)

日服就是官服，不用考虑和谐之类的东西。

从这个文件来看，这个好像是国产日本游戏。

APK里面有一部分资源，但是不全，还是得安装游戏然后热更新。总共就2G的样子，还是挺友好的。

### 静态资源

![image-20251110221617440](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511102216547.webp)

本体包里面有一个`unityAssets.apk`，解压后再次解压，找到assets目录下的model目录，这里就是静态资源

![image-20251110221638504](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511102216579.webp)

### 热更新资源路径

模拟器下载后的路径。

![image-20251110190052987](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511101900066.webp)



把静态资源的model和这个热更资源的model合并一下，有三个重复的文件，选择保留热更资源的文件（应该体积会更大一点）。

### 解密

一眼FakeHeader

![image-20251110182918419](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511101829513.webp)



### 导出Spine



然后搜索一下官服最新推文的角色貂蝉的新皮肤-晓月白露。可以确定没什么问题了，直接导出筛选项即可。

![image-20251110190838495](https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/202511101908609.webp)

发现这里有`texture_01`命名的纹理图，说明肯定有Live2D模型。

导出后整理一下，就这几个是关键的，其他的什么家具和npc我懒得看就删了，还有几个目录是Live2D的，这里也删除了。

![image-20251110223745163](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511102237235.webp)

他这个导出后骨骼和纹理集在单独的一个目录，而不是根目录。

可以只保留一级目录，然后把二级目录的内容递归提取到一级目录。

[ExtractSecondaryFiles.py](https://github.com/violet-wdream/.Scripts/blob/main/Utils/FileOperation/ExtractSecondaryFiles.py)

### 导出Live2D

本来以为只有Spine，仔细一看发现还有Live2D的资源，就是这个游戏的婚皮。导出路径是spine，但是确实就是Live2D模型。

![image-20251110192406559](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511101924627.webp)

Mod版直接导出L2D模型的话花嫁模型的动作有点问题，显示没有动作，但是实际上搜索文件路径是可以查找到不少相应的动作。

![image-20251110192527326](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511101925390.webp)

但是这个萝莉模型`\models\spine\spine_bedroom\lolis`都是完整有动作的模型

可能是因为他这个实际文件存放位置跟AS提取部分代码预设的不太一样吧。

但是暂时没有其他版本的AS能同时解密和导出Live2D了。

不过也就是按照以下步骤处理

1. 先一键导出所有的Live2D模型，得到初始目录`.\Live2DOutput\assets\assetspackage\models\spine\spine_huajia\...`

2. 导出分组设置为容器路径Container Path

3. AS搜索并导出所有的motion3后缀文件，在`.\Live2DOutput\assets`路径下导出，以蔡文姬为例，动作导出后会在

   `.\Live2DOutput\assets\assetspackage\models\spine\spine_huajia\huajia_caiwenji01\motions`然后把这个`motions`文件夹放到

   `.\Live2DOutput\assets\assetspackage\models\spine\spine_huajia\huajia_caiwenji01\huajia_caiwenji01`里面去（没几个模型，所以这个部分手动解决），这样就形成了完整的L2D结构

4. 脚本批量为所有motion3后缀文件添加json后缀

5. 脚本批量修改model3配置文件，其实也就是动作没有导入，所以只需要补充motions键的值即可。

6. 测试

![image-20251110212939098](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511102129221.webp)

```python
import os
import json
import glob
from pathlib import Path

def main():
    print("开始查找 Live2D 模型...")

    # 使用 Path 更简洁地遍历所有 .moc3 文件
    moc3_files = list(Path('.').rglob('*.moc3'))
    if not moc3_files:
        print("未找到任何 .moc3 文件")
        return

    print(f"找到 {len(moc3_files)} 个 Live2D 模型")
    processed = set()

    for moc3_path in moc3_files:
        model_dir = moc3_path.parent
        if model_dir in processed:
            continue

        print(f"\n处理模型: {model_dir}")

        # 1. 处理 motions 目录：自动添加 .json 后缀
        motions_dir = model_dir / 'motions'
        if not motions_dir.exists():
            print("  未找到 motions 目录，跳过")
            continue

        motion_files = []
        for motion_path in motions_dir.glob('*.motion3'):
            new_path = motion_path.with_suffix('.motion3.json')
            if not new_path.exists():
                try:
                    motion_path.rename(new_path)
                    print(f"  重命名: {motion_path.name} → {new_path.name}")
                except Exception as e:
                    print(f"  重命名失败 {motion_path.name}: {e}")
            motion_files.append(new_path.name)

        # 包含已存在的 .motion3.json
        motion_files.extend([p.name for p in motions_dir.glob('*.motion3.json')])
        motion_files = sorted(set(motion_files))  # 去重排序

        if not motion_files:
            print("  未找到任何 .motion3.json 动作文件")
            continue

        print(f"  发现 {len(motion_files)} 个动作:")
        for f in motion_files[:10]:  # 只显示前10个，避免刷屏
            print(f"    - {f}")
        if len(motion_files) > 10:
            print(f"    ... 共 {len(motion_files)} 个")

        # 2. 获取模型名称
        model_name = moc3_path.stem

        # 3. 自动收集资源
        textures = [f"textures/{p.name}" for p in (model_dir / 'textures').glob('*.png')] if (model_dir / 'textures').exists() else []
        physics_path = model_dir / f"{model_name}.physics3.json"
        physics = f"{model_name}.physics3.json" if physics_path.exists() else None

        # 4. 构建 Motions 结构
        motions_data = {
            f.removesuffix('.motion3.json').removesuffix('.json'): [{"File": f"motions/{f}"}]
            for f in motion_files
        }

        # 5. 读取或创建 .model3.json
        model_json_path = model_dir / f"{model_name}.model3.json"
        if model_json_path.exists():
            with open(model_json_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            print(f"  更新现有 {model_json_path.name}")
        else:
            print(f"  创建新的 {model_json_path.name}")
            data = {
                "Version": 3,
                "Name": model_name,
                "FileReferences": {
                    "Moc": f"{model_name}.moc3",
                    "Textures": textures,
                    "Physics": physics,
                    "Pose": None,
                    "DisplayInfo": None,
                    "Motions": {},
                    "Expressions": []
                },
                "Groups": [
                    {"Target": "Parameter", "Name": "EyeBlink", "Ids": ["ParamEyeROpen", "ParamEyeLOpen"]},
                    {"Target": "Parameter", "Name": "LipSync", "Ids": ["ParamMouthForm", "ParamMouthOpenY"]}
                ]
            }

        # 强制更新 Motions（保留其他自定义内容）
        data.setdefault("FileReferences", {})["Motions"] = motions_data

        # 6. 写回文件（美化 JSON）
        try:
            with open(model_json_path, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
            print(f"  已保存: {model_json_path.name}")
            print(f"  更新动作组: {', '.join(motions_data.keys())}")
        except Exception as e:
            print(f"  保存失败: {e}")

        processed.add(model_dir)

    print(f"\n完成！共处理 {len(processed)} 个模型")

if __name__ == "__main__":
    main()
```
