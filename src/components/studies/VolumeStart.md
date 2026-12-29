游戏包名-版本：

包名：Qoo获取/最近下载的目录。版本：模拟器右键查看信息。

或者用Blocker查看[Release v2.0.5839 · lihenggui/blocker](https://github.com/lihenggui/blocker/releases/tag/v2.0.5839)

参考过的攻略：

[基础的解包教学 - 教学 - Live2DHub](https://live2dhub.com/t/topic/4681)

二油资源下载器：

https://live2dhub.com/uploads/short-url/4CePVk4JsJ8tWfEZK6uBtfXGxZI.zip 

[来自蝙蝠侠](https://live2dhub.com/t/topic/3741)

[resdownloader - Software Download](https://resdownload.7sec.fun/resdownloader/)  资源多，要手动设置代理，跟模拟器代理一个操作。代理软件开局域网连接，ipconfig查一下局域网的IPv4拼接一下代理端口，EroLab基本上就那几个头牌能看。

![image-20251116141643552](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511161416677.webp)

如何给模拟器设置代理：

1. 代理软件打开局域网连接。
2. 模拟器内设置WLAN信息，主机名为物理机IPv4地址，端口为代理软件端口，保存。
3. 
    ![image-20251113144509044](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202511131445106.webp)

一个重要的结论，如果你能提取一部分的资源，但是不能提取另一部分（出错），大概率是需要APK静态资源和热更新资源合并。这个结论适用于所有加密方式。因为APK里面已经有的资源肯定不会再让你下载一遍，所以这两个部分必须要合并。在某些资源缺失/解密错误时候可以尝试。

后续如果还需要获取新角色模型可以记住文件路径，然后更新后按照时间排序。

比如碧蓝航线的的就很简单

## AS合集

1. Mod版本[Release AssetStudioMod v0.19.0 · aelurum/AssetStudio](https://github.com/aelurum/AssetStudio/releases/tag/v0.19.0)： 可以一键导出Live2D，可识别FakeHeader，不能解UniyCN








目前只有个Plugin版本可行，但是行的不是很多。。

有个Linq选择异常，没有处理。

```
************** 异常文本 **************
System.InvalidOperationException: Sequence contains no matching element
   at System.Linq.ThrowHelper.ThrowNoMatchException()
   at UnityLive2DExtractor.Live2DExtractor.Extract(AssetsManager assetsManager, String folderPath) in E:\Project\Ahykal\StudioPluginVer\Plugins\Live2d\Live2DExtractor.cs:line 456
   at Plugins.Ahykal.L2DPlugin.<>c__DisplayClass6_1.<Run>b__7() in E:\Project\Ahykal\StudioPluginVer\Plugins\Live2d\L2DPlugin.cs:line 24
   at System.Threading.ExecutionContext.RunFromThreadPoolDispatchLoop(Thread threadPoolThread, ExecutionContext executionContext, ContextCallback callback, Object state)
--- End of stack trace from previous location ---
   at System.Threading.ExecutionContext.RunFromThreadPoolDispatchLoop(Thread threadPoolThread, ExecutionContext executionContext, ContextCallback callback, Object state)
   at System.Threading.Tasks.Task.ExecuteWithThreadLocal(Task& currentTaskSlot, Thread threadPoolThread)
--- End of stack trace from previous location ---
   at Plugins.Ahykal.L2DPlugin.<>c__DisplayClass6_0.<<Run>b__6>d.MoveNext() in E:\Project\Ahykal\StudioPluginVer\Plugins\Live2d\L2DPlugin.cs:line 24
--- End of stack trace from previous location ---
   at System.Threading.Tasks.Task.<>c.<ThrowAsync>b__128_0(Object state)
   at InvokeStub_SendOrPostCallback.Invoke(Object, Object, IntPtr*)
   at System.Reflection.MethodInvoker.Invoke(Object obj, IntPtr* args, BindingFlags invokeAttr)
```



Spine添加皮肤（插槽变化）的一种办法：新建config，然后控制器里添加需要变更的插槽id，保存，然后就会记录这几个插槽的当前value，如果需要有的是半透明的可以单独放在另一个id组里面，然后value改一下。

![image-20260117005706738](https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/202601170057857.webp)
