let currentOml2d = null;
let isSelectListenerBound = false;

function getAssetBaseUrl() {
    return (window.__ASSET_BASE_URL__ || '').replace(/\/$/, '');
}

function resolveAssetUrl(path) {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const base = getAssetBaseUrl();
    if (!base) return path;
    return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

async function loadModelsJson() {
    const url = resolveAssetUrl('/assets/l2d/models.json');
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${url})`);
    }
    const rawModels = await response.json();
    return rawModels.map((model) => ({
        ...model,
        path: Array.isArray(model.path)
            ? model.path.map(resolveAssetUrl)
            : resolveAssetUrl(model.path),
    }));
}

function populateModelSelect(models) {
    const select = document.getElementById('modelIndexSelect');
    if (!select) return;
    select.textContent = '';
    models.forEach((item, index) => {
        const opt = document.createElement('option');
        opt.value = String(index);
        opt.textContent = item.name;
        select.appendChild(opt);
    });
}

function setupModelLoader(oml2d) {
    const select = document.getElementById('modelIndexSelect');
    if (!select) return;
    currentOml2d = oml2d;
    select.value = String(oml2d.modelIndex || 0);
    if (!isSelectListenerBound) {
        select.addEventListener('change', function () {
            if (currentOml2d) {
                currentOml2d.loadModelByIndex(Number(select.value));
            }
        });
        isSelectListenerBound = true;
    }
}

async function OML2DStart() {
    if (currentOml2d) {
        currentOml2d.stageSlideIn();
        return currentOml2d;
    }
    const omModels = await loadModelsJson();
    if (!omModels.length) {
        throw new Error('No models found in models.json');
    }
    populateModelSelect(omModels);

    const instance = OML2D.loadOml2d({
        parentElement: document.getElementById('l2d-stage-host') || document.body,
        dockedPosition: "right",
        menus: {
            disable: false,
            items: [
                {
                    id: "Rest",
                    icon: "icon-rest",
                    title: "休息",
                    onClick(i) {
                        var t;
                        i.statusBarOpen((t = i.options.statusBar) == null ? void 0 : t.restMessage);
                        i.clearTips();
                        i.setStatusBarClickEvent(() => {
                            i.statusBarClose();
                            i.stageSlideIn();
                            i.statusBarClearEvents();
                        });
                        i.stageSlideOut();
                    }
                },
                {
                    id: "ReloadModel",
                    icon: "icon-loading",
                    title: "刷新模型",
                    onClick(i) {
                        i.reloadModel();
                    }
                },
                {
                    id: "SwitchModels",
                    icon: "unorderedlist",
                    title: "换模型",
                    onClick(i) {
                        const wrap = document.getElementById('l2d-select-wrap');
                        if (wrap) {
                            wrap.classList.toggle('is-open');
                        }
                        setupModelLoader(i);
                    }
                },
                {
                    id: "SwitchModelClothes",
                    icon: "icon-skin",
                    title: "换衣服",
                    onClick(i) {
                        i.loadNextModelClothes();
                    }
                },
                {
                    id: "ToggleTips",
                    icon: "icon-guanbi",
                    title: "关闭对话框",
                    onClick(i) {
                        i.clearTips();
                        if (i.tips.style.display === "none") {
                            i.tips.style.display = "block";
                        } else {
                            i.tips.style.display = "none";
                        }
                    }
                },
                {
                    id: "ShowHitAreaFrames",
                    icon: "icon-suoxiao",
                    title: "显示可点击区域",
                    onClick(i) {
                        const index = i.modelIndex;
                        const model = i.options.models[index];
                        const show = !model.showHitAreaFrames;
                        show ? i.showModelHitAreaFrames() : i.hideModelHitAreaFrames();
                        model.showHitAreaFrames = show;
                    }
                },
                {
                    id: "SwitchEmoji",
                    icon: "icon-biaoqing",
                    title: "切换表情",
                    onClick(i) {
                        if (i.models.model?.internalModel.motionManager.expressionManager == null) {
                            i.tips.notification("当前模型没有表情~");
                        } else {
                            i.models.model?.internalModel.motionManager.expressionManager?.setRandomExpression();
                        }
                    }
                },
                {
                    id: "Github",
                    icon: "github-fill",
                    title: "Github",
                    onClick() {
                        window.open("https://github.com/violet-wdream");
                    }
                },
                {
                    id: "About",
                    icon: "icon-about",
                    title: "关于",
                    onClick() {
                        window.open("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
                    },
                }
            ],
        },
        statusBar: {
            disable: !1,
            transitionTime: 800,
            switchingMessage: "正在切换",
            loadingMessage: "加载中",
            loadSuccessMessage: "加载成功",
            loadFailMessage: "加载失败",
            reloadMessage: "重新加载",
            restMessage: "看板娘休息中",
            restMessageDuration: 8e3,
            loadingIcon: "icon-loading",
            errorColor: "#ff0000",
        },
        tips: {
            interval: 5500,
            style: {
                display: "none",
                position: "absolute",
                fontSize: "15px",
                borderRadius: "10px",
                filter: "drop-shadow(0 0 5px #999)",
                border: "2px solid #fff",
                color: "#fff",
                padding: "5px 5px",
                opacity: 0,
                visibility: "hidden",
                transform: "translateX(-50%)",
                textAlign: "center",
                justifyContent: "center",
                animationDuration: "1000ms,1000ms",
                animationFillMode: "forwards, none",
                animationIterationCount: "1, infinite",
                width: "40%",
                left: "10%",
                top: "0px",
                alignItems: "center",
                minHeight: "100px",
                zIndex: 9999,
            },
            messageLine: 3,
            welcomeTips: {
                message: {
                    daybreak: "早上好！一日之计在于晨，美好的一天就要开始了。",
                    morning: "上午好！工作顺利嘛，不要久坐，多起来走动走动哦！",
                    noon: "中午了，工作了一个上午，现在是午餐时间！",
                    afternoon: "午后很容易犯困呢，来杯咖啡吧~",
                    dusk: "傍晚了！工作一天幸苦啦~",
                    night: "晚上好，今天过得怎么样呢？",
                    lateNight: "已经这么晚了呀，早点休息吧，晚安~",
                    weeHours: "这么晚还不睡吗？当心熬夜秃头哦！"
                },
                duration: 6e3,
                priority: 3
            },
            idleTips: {
                wordTheDay(wordTheDayData) {
                    return `${wordTheDayData.hitokoto}    by.${wordTheDayData.from}`;
                }
            },
            copyTips: {
                message: ['复制了啥?记得标明出处哟！']
            },
        },
        models: omModels,
    });

    currentOml2d = instance;
    setupModelLoader(instance);
    return instance;
}

function OML2DStop() {
    const wrap = document.getElementById('l2d-select-wrap');
    if (wrap) wrap.classList.remove('is-open');
    if (currentOml2d) {
        try {
            currentOml2d.clearTips();
            currentOml2d.stageSlideOut();
        } catch (err) {
            console.warn('OML2DStop warning:', err);
        }
    }
    const stage = document.getElementById('oml2d-stage');
    if (stage) stage.style.display = 'none';
    const statusBar = document.getElementById('oml2d-statusBar');
    if (statusBar) statusBar.style.display = 'none';
}

function OML2DResume() {
    const stage = document.getElementById('oml2d-stage');
    if (stage) stage.style.display = '';
    const statusBar = document.getElementById('oml2d-statusBar');
    if (statusBar) statusBar.style.display = '';
    if (currentOml2d) {
        currentOml2d.stageSlideIn();
    }
}

window.OML2DStart = OML2DStart;
window.OML2DStop = OML2DStop;
window.OML2DResume = OML2DResume;
