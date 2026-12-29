# Unity 2D chatper 2--地图绘制技巧总结

- 方向
  - [x] Unity 2D
  - [ ] 逆向与安全

- 分类
  - [ ] 项目入门
  - [ ] 组件与脚本
  - [x] 地图绘制
  - [ ] 状态机
  - [ ] 问题排查
  - [ ] CTF
  - [ ] 逆向工程

---
## 阴影拱门

在一个Grid下新建多个图层，设置Tilemap1图层顺序为1

![image-20250226110143157](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261101179.webp)

![image-20250226113317883](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261133912.webp)

Tilemap0

![image-20250226110215686](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261102718.webp)

Tilemap1

![image-20250226110251510](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261102543.webp)

拱门中间是空的显然不太合适，可以考虑使用纯黑的色块表示阴影，将Tilemap1的可视性关闭，画板选中Tilemap0，在Tilemap0中拱门位置涂黑

![image-20250226110626986](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261106005.webp)

![image-20250226114442405](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261144430.webp)

![image-20250226110435461](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261104487.webp)

然后再恢复Tilemap1的可视性

![image-20250226110518945](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261105969.webp)

### 成品展示

![image-20250226114031138](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202502261140167.webp)

### 用途

1. 可以当作下一个场景的传送点







