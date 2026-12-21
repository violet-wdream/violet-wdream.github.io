import panels from '../components/live2d-panels.html?raw';
import panelStyles from '../styles/live2d-panels.css?inline';
import catalogStyles from '../styles/model-catalog.css?inline';
import { isGalleryRoute, L2D_STORAGE_KEYS } from './model-route';
import { prepareLive2D } from './live2d-resources';
import { navigate } from 'astro:transitions/client';
import type {
  Live2DModelInfo,
  Live2DPlayer,
  Live2DRenderSettings,
  Live2DRenderStats,
} from './live2d-player';
import type {
  SpineModelEntry,
  SpineModelInfo,
  SpinePlayer,
  SpineRenderSettings,
  SpineRenderStats,
} from './spine-player';
import {
  buildModelListItem,
  filterModelCatalog,
  getLive2DCatalog,
  importWithRetry,
  live2dEntries,
  observeModelImages,
  prepareGalleryTransition,
  readLive2DInteractionSettings,
  readSharedRenderSettings,
  readStoredIndex,
  readStoredLive2DIndex,
  renderLive2DMotionsList,
  renderSpineAnimationsList,
} from './model-showcase';
import spineModelsData from '../data/spine-models.json';

const STORAGE_KEY = L2D_STORAGE_KEYS.enabled;
const ENGINE_STORAGE_KEY = L2D_STORAGE_KEYS.engine;
const SPINE_INDEX_STORAGE_KEY = L2D_STORAGE_KEYS.spineIndex;
const spineEntries = spineModelsData as SpineModelEntry[];
const win = window as unknown as Record<string, unknown>;

// Static, first-party controls travel with the opt-in module. Keep the styles
// in the persisted root so ClientRouter head swaps cannot drop them.
function installPanels() {
  const slot = document.querySelector<HTMLTemplateElement>('#l2d-group-template');
  if (!slot) return;
  const template = document.createElement('template');
  template.innerHTML = panels;
  template.content.querySelector('[data-widget-group]')!.replaceWith(slot.content);
  const style = document.createElement('style');
  style.textContent = catalogStyles + panelStyles;
  slot.replaceWith(style, template.content);
}

export function mountWidget() {
  installPanels();
  let player: Live2DPlayer | null = null;
  let initPromise: Promise<Live2DPlayer> | null = null;
  let spinePlayer: SpinePlayer | null = null;
  let spineInitPromise: Promise<SpinePlayer> | null = null;
  let activeEngine: 'live2d' | 'spine' =
    localStorage.getItem(ENGINE_STORAGE_KEY) === 'spine' ? 'spine' : 'live2d';
  let pickerTab: 'live2d' | 'spine' = activeEngine;
  let active = false;
  let docked = false;
  let selection = 0;
  let icons: IntersectionObserver | undefined;
  const canPlay = () => active && !docked && !isGalleryRoute();
  const assetBase = document.getElementById('l2d-persist-root')?.dataset.assetBase || '';
  function watchIcons() {
    icons?.disconnect();
    icons = observeModelImages(document.getElementById('l2d-list'));
  }
  document.addEventListener('astro:before-swap', () => icons?.disconnect());
  let wasOnGallery = isGalleryRoute();
  let live2dListBuilt = false;
  let spineListBuilt = false;

  const getRoot = () => document.getElementById('l2d-persist-root');

  function showToast(msg: string) {
    const toast = document.getElementById('l2d-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.removeAttribute('hidden');
    window.setTimeout(() => toast.setAttribute('hidden', ''), 4500);
  }

  function syncToggleBtn(onGallery = isGalleryRoute()) {
    const btn = document.getElementById('l2d-toggle-btn');
    if (!btn) return;
    if (onGallery) {
      btn.setAttribute('hidden', '');
    } else {
      btn.removeAttribute('hidden');
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function syncPanelButtons() {
    const pickerOpen = !document.getElementById('l2d-picker')?.hasAttribute('hidden');
    const motionOpen = !document.getElementById('l2d-motion-panel')?.hasAttribute('hidden');
    const settingsOpen = !document.getElementById('l2d-settings-panel')?.hasAttribute('hidden');
    const pickerBtn = document.getElementById('l2d-picker-btn');
    const motionBtn = document.getElementById('l2d-motion-btn');
    const settingsBtn = document.getElementById('l2d-settings-btn');
    if (pickerBtn) {
      pickerBtn.classList.toggle('is-open', pickerOpen);
      pickerBtn.setAttribute('aria-expanded', String(pickerOpen));
    }
    if (motionBtn) {
      motionBtn.classList.toggle('is-open', motionOpen);
      motionBtn.setAttribute('aria-expanded', String(motionOpen));
    }
    if (settingsBtn) {
      settingsBtn.classList.toggle('is-open', settingsOpen);
      settingsBtn.setAttribute('aria-expanded', String(settingsOpen));
    }
  }

  function closeAllPanels() {
    icons?.disconnect();
    document.getElementById('l2d-picker')?.setAttribute('hidden', '');
    document.getElementById('l2d-motion-panel')?.setAttribute('hidden', '');
    document.getElementById('l2d-settings-panel')?.setAttribute('hidden', '');
    syncPanelButtons();
  }

  function filterModelList() {
    filterModelCatalog('l2d', pickerTab);
  }

  function setPickerTab(tab: 'live2d' | 'spine') {
    pickerTab = tab;
    document.querySelectorAll<HTMLElement>('[data-l2d-tab]').forEach((btn) => {
      const isCurrent = btn.dataset.l2dTab === tab;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-selected', String(isCurrent));
    });
    filterModelList();
  }

  function updateStageHosts() {
    const l2dHost = document.getElementById('l2d-canvas-host');
    const spHost = document.getElementById('l2d-spine-host');
    if (activeEngine === 'spine') {
      l2dHost?.setAttribute('hidden', '');
      spHost?.removeAttribute('hidden');
    } else {
      spHost?.setAttribute('hidden', '');
      l2dHost?.removeAttribute('hidden');
    }
  }

  function syncSharedSettingButtons(
    stageSize: 'sm' | 'md' | 'lg',
    resolutionScale: 1 | 1.5 | 2,
    antialias: boolean
  ) {
    getRoot()?.setAttribute('data-stage-size', stageSize);

    document.querySelectorAll<HTMLElement>('[data-l2d-stage]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.l2dStage === stageSize);
    });

    document.querySelectorAll<HTMLElement>('[data-l2d-scale]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.l2dScale) === resolutionScale);
    });

    document.querySelectorAll<HTMLElement>('[data-l2d-aa]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.l2dAa === '1') === antialias);
    });
  }

  function syncLive2DSettingsUI(settings: Live2DRenderSettings, stats: Live2DRenderStats) {
    if (activeEngine !== 'live2d') return;
    syncSharedSettingButtons(settings.stageSize, settings.resolutionScale, settings.antialias);

    const presetMap: Record<
      string,
      Pick<Live2DRenderSettings, 'textureLod' | 'resolutionScale' | 'maxAnisotropy' | 'antialias'>
    > = {
      eco: { textureLod: 'quarter', resolutionScale: 1, maxAnisotropy: 1, antialias: false },
      balanced: { textureLod: 'half', resolutionScale: 1.5, maxAnisotropy: 2, antialias: true },
      high: { textureLod: 'full', resolutionScale: 2, maxAnisotropy: 4, antialias: true },
    };

    document.querySelectorAll<HTMLElement>('[data-l2d-preset]').forEach((btn) => {
      const key = btn.dataset.l2dPreset || '';
      const ref = presetMap[key];
      const match =
        !!ref &&
        ref.textureLod === settings.textureLod &&
        ref.resolutionScale === settings.resolutionScale &&
        ref.maxAnisotropy === settings.maxAnisotropy &&
        ref.antialias === settings.antialias;
      btn.classList.toggle('is-active', match);
    });

    document.querySelectorAll<HTMLElement>('[data-l2d-follow]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.l2dFollow === '1') === settings.mouseFollow);
    });

    document.querySelectorAll<HTMLElement>('[data-l2d-hitarea]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.l2dHitarea === '1') === settings.showHitAreas);
    });

    document.querySelectorAll<HTMLElement>('[data-l2d-lod]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.l2dLod === settings.textureLod);
    });

    document.querySelectorAll<HTMLElement>('[data-l2d-aniso]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.l2dAniso) === settings.maxAnisotropy);
    });

    const statsEl = document.getElementById('l2d-render-stats');
    if (statsEl) {
      const lodText = settings.textureLod === 'quarter' ? '1/4' : settings.textureLod === 'half' ? '1/2' : 'FULL';
      const texText = stats.textureWidth ? `TEX ${stats.textureWidth}` : 'TEX ---';
      statsEl.textContent = `CANVAS ${stats.canvasWidth}×${stats.canvasHeight} // ${texText} // ${lodText}`;
    }
  }

  function syncSpineSettingsUI(settings: SpineRenderSettings, stats: SpineRenderStats) {
    if (activeEngine !== 'spine') return;
    syncSharedSettingButtons(settings.stageSize, settings.resolutionScale, settings.antialias);

    document.querySelectorAll<HTMLElement>('[data-spine-speed]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.spineSpeed) === settings.speed);
    });

    document.querySelectorAll<HTMLElement>('[data-spine-loop]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.spineLoop === '1') === settings.loop);
    });

    document.querySelectorAll<HTMLElement>('[data-spine-pma]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.spinePma === '1') === settings.pma);
    });

    document.querySelectorAll<HTMLElement>('[data-spine-mix]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.spineMix) === settings.defaultMix);
    });

    document.querySelectorAll<HTMLElement>('[data-spine-bg]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.spineBg === '1') === settings.showBackground);
    });

    const bgRow = document.getElementById('l2d-spine-bg-row');
    if (bgRow) {
      if (spinePlayer?.getModelInfo()?.hasBackground) bgRow.removeAttribute('hidden');
      else bgRow.setAttribute('hidden', '');
    }

    const statsEl = document.getElementById('l2d-render-stats');
    if (statsEl) {
      statsEl.textContent = `CANVAS ${stats.canvasWidth}×${stats.canvasHeight} // SPINE ${stats.version} // ${stats.speed}x`;
    }
  }

  function syncSettingsScope() {
    document.querySelectorAll<HTMLElement>('[data-cfg-scope]').forEach((row) => {
      const scope = row.dataset.cfgScope;
      if (scope === activeEngine) row.removeAttribute('hidden');
      else row.setAttribute('hidden', '');
    });
    if (activeEngine === 'live2d' && player) {
      syncLive2DSettingsUI(player.getRenderSettings(), player.getRenderStats());
    } else if (activeEngine === 'spine' && spinePlayer) {
      syncSpineSettingsUI(spinePlayer.getRenderSettings(), spinePlayer.getRenderStats());
    }
  }

  function highlightLive2DMotion(group: string, index: number) {
    document.getElementById('l2d-motion-list')?.querySelectorAll<HTMLElement>('.l2d-motion-item').forEach((row) => {
      const match = row.dataset.group === group && Number(row.dataset.index) === index;
      row.classList.toggle('is-active', match);
    });
  }

  function highlightSpineAnimation(name: string) {
    document.getElementById('l2d-motion-list')?.querySelectorAll<HTMLElement>('.l2d-motion-item').forEach((row) => {
      row.classList.toggle('is-active', row.dataset.spineAnim === name);
    });
  }

  function buildLive2DMotionList(info: Live2DModelInfo) {
    const listEl = document.getElementById('l2d-motion-list');
    const countEl = document.getElementById('l2d-motion-count');
    const headingEl = document.getElementById('l2d-motion-heading');
    if (!listEl) return;
    const meta = renderLive2DMotionsList(info, listEl);
    if (headingEl) headingEl.textContent = meta.heading;
    if (countEl) countEl.textContent = String(meta.count).padStart(2, '0');
  }

  function buildSpineMotionList(info: SpineModelInfo) {
    const listEl = document.getElementById('l2d-motion-list');
    const countEl = document.getElementById('l2d-motion-count');
    const headingEl = document.getElementById('l2d-motion-heading');
    if (!listEl) return;
    const meta = renderSpineAnimationsList(info, listEl);
    if (headingEl) headingEl.textContent = meta.heading;
    if (countEl) countEl.textContent = String(meta.count).padStart(2, '0');
  }

  function markActiveModelItem(kind: 'live2d' | 'spine', index: number) {
    document.getElementById('l2d-list')?.querySelectorAll<HTMLElement>('.l2d-item').forEach((row) => {
      const match = row.dataset.kind === kind && Number(row.dataset.index) === index;
      row.classList.toggle('is-active', match);
    });
  }

  function updateLive2DModelUI(info: Live2DModelInfo) {
    if (activeEngine !== 'live2d') return;
    const nameEl = document.getElementById('l2d-model-name');
    const badgeEl = document.getElementById('l2d-model-badge');
    const costumeBtn = document.getElementById('l2d-costume-btn');
    if (nameEl) nameEl.textContent = info.name;
    if (badgeEl) badgeEl.textContent = String(info.index + 1).padStart(3, '0');
    if (costumeBtn) {
      if (info.costumeCount > 1) costumeBtn.removeAttribute('hidden');
      else costumeBtn.setAttribute('hidden', '');
    }
    markActiveModelItem('live2d', info.index);
    buildLive2DMotionList(info);
  }

  function updateSpineModelUI(info: SpineModelInfo) {
    if (activeEngine !== 'spine') return;
    const nameEl = document.getElementById('l2d-model-name');
    const badgeEl = document.getElementById('l2d-model-badge');
    const costumeBtn = document.getElementById('l2d-costume-btn');
    if (nameEl) nameEl.textContent = info.name;
    if (badgeEl) badgeEl.textContent = info.version;
    if (costumeBtn) {
      if (info.skins.length > 1) costumeBtn.removeAttribute('hidden');
      else costumeBtn.setAttribute('hidden', '');
    }
    markActiveModelItem('spine', info.index);
    buildSpineMotionList(info);
  }

  function readStoredSpineIndex(): number {
    return readStoredIndex(SPINE_INDEX_STORAGE_KEY, spineEntries.length);
  }

  function ensureSpineListBuilt() {
    const listEl = document.getElementById('l2d-list');
    const spCountEl = document.getElementById('l2d-count-spine');
    if (spCountEl) spCountEl.textContent = String(spineEntries.length).padStart(2, '0');
    if (!listEl || spineListBuilt) return;
    spineListBuilt = true;

    const frag = document.createDocumentFragment();
    spineEntries.forEach((s, idx) => {
      frag.appendChild(
        buildModelListItem('spine', idx, s, s.version)
      );
    });

    listEl.appendChild(frag);
    setPickerTab(pickerTab);
  }

  function ensureLive2DListBuilt() {
    ensureSpineListBuilt();
    const listEl = document.getElementById('l2d-list');
    const l2dCountEl = document.getElementById('l2d-count-live2d');
    const catalog = getLive2DCatalog();
    if (l2dCountEl) l2dCountEl.textContent = String(catalog.length).padStart(3, '0');
    if (!listEl || live2dListBuilt) return;
    live2dListBuilt = true;

    const frag = document.createDocumentFragment();
    catalog.forEach((m) => {
      frag.appendChild(
        buildModelListItem('live2d', m.index, m, m.cubism)
      );
    });

    const firstSpine = listEl.querySelector('.l2d-item[data-kind="spine"]');
    if (firstSpine) {
      listEl.insertBefore(frag, firstSpine);
    } else {
      listEl.appendChild(frag);
    }
    setPickerTab(pickerTab);
  }

  function setDocked(nextDocked: boolean) {
    docked = nextDocked;
    const stageWrap = document.getElementById('l2d-stage-wrap');
    const dockPill = document.getElementById('l2d-dock-pill');
    if (docked) {
      stageWrap?.setAttribute('hidden', '');
      closeAllPanels();
      dockPill?.removeAttribute('hidden');
      player?.setActive(false);
      spinePlayer?.setActive(false);
    } else {
      dockPill?.setAttribute('hidden', '');
      stageWrap?.removeAttribute('hidden');
      if (activeEngine === 'live2d') player?.setActive(active);
      else spinePlayer?.setActive(active);
    }
  }

  async function ensurePlayer(): Promise<Live2DPlayer> {
    if (!initPromise) {
      initPromise = (async () => {
        const root = getRoot();
        const canvasHost = document.getElementById('l2d-canvas-host');
        const loadingEl = document.getElementById('l2d-loading');
        if (!root || !canvasHost) {
          throw new Error('Live2D container missing');
        }

        const { Live2DPlayer: PlayerClass } = await importWithRetry(
          () => import('./live2d-player')
        );
        const instance = new PlayerClass({
          container: canvasHost,
          models: live2dEntries,
          assetBaseUrl: root.getAttribute('data-asset-base') || '',
          onLoadingChange: (isLoading) => {
            if (!loadingEl || activeEngine !== 'live2d') return;
            if (isLoading) loadingEl.removeAttribute('hidden');
            else loadingEl.setAttribute('hidden', '');
          },
          onModelChange: (info) => {
            updateLive2DModelUI(info);
          },
          onMotionPlay: (group, index) => {
            highlightLive2DMotion(group, index);
          },
          onSettingsChange: (settings, stats) => {
            syncLive2DSettingsUI(settings, stats);
          },
          onError: (err) => {
            console.error('Live2D 加载失败:', err);
            showToast('Live2D 模型加载失败（本地请确认 assets/l2d 存在，线上需配置 PUBLIC_ASSET_BASE_URL）。');
          },
        });

        player = instance;
        win.__l2dPlayer = instance;
        syncLive2DSettingsUI(instance.getRenderSettings(), instance.getRenderStats());
        instance.setActive(false);
        await instance.init(null);
        syncLive2DSettingsUI(instance.getRenderSettings(), instance.getRenderStats());
        return instance;
      })().catch((err) => {
        initPromise = null;
        player?.destroy();
        delete win.__l2dPlayer;
        player = null;
        throw err;
      });
    }
    return initPromise;
  }

  async function ensureSpinePlayer(): Promise<SpinePlayer> {
    if (spinePlayer) return spinePlayer;
    if (!spineInitPromise) {
      spineInitPromise = (async () => {
        const root = getRoot();
        const spineHost = document.getElementById('l2d-spine-host');
        const loadingEl = document.getElementById('l2d-loading');
        if (!root || !spineHost) {
          throw new Error('Spine container missing');
        }

        const shared = player?.getRenderSettings();
        const storedShared = readSharedRenderSettings();
        const { SpinePlayer: SpinePlayerClass } = await importWithRetry(
          () => import('./spine-player')
        );
        const sp = new SpinePlayerClass({
          container: spineHost,
          models: spineEntries,
          assetBaseUrl: root.getAttribute('data-asset-base') || '',
          initialShared: shared
            ? {
                stageSize: shared.stageSize,
                resolutionScale: shared.resolutionScale,
                antialias: shared.antialias,
              }
            : storedShared,
          onLoadingChange: (isLoading) => {
            if (!loadingEl || activeEngine !== 'spine') return;
            if (isLoading) loadingEl.removeAttribute('hidden');
            else loadingEl.setAttribute('hidden', '');
          },
          onModelChange: (info) => {
            updateSpineModelUI(info);
            syncSettingsScope();
          },
          onAnimationPlay: (name) => {
            highlightSpineAnimation(name);
          },
          onSettingsChange: (settings, stats) => {
            syncSpineSettingsUI(settings, stats);
          },
          onError: (err) => {
            console.error('Spine 加载失败:', err);
            showToast('Spine 模型加载失败，请检查模型版本或 assets/spine 资源。');
          },
        });

        sp.setActive(false);
        spinePlayer = sp;
        win.__spinePlayer = sp;
        return sp;
      })().catch((err) => {
        spineInitPromise = null;
        spinePlayer = null;
        throw err;
      });
    }
    return spineInitPromise;
  }

  async function switchToLive2D(index: number) {
    const request = ++selection;
    activeEngine = 'live2d';
    localStorage.setItem(ENGINE_STORAGE_KEY, 'live2d');
    spinePlayer?.suspend();
    updateStageHosts();
    syncSettingsScope();
    if (!player) prepareLive2D(live2dEntries[index], assetBase, () => request === selection && active && !isGalleryRoute());
    const l2d = await ensurePlayer();
    if (request !== selection || !active || isGalleryRoute()) return;
    const info = l2d.getModelInfo();
    if (info?.index === index && !l2d.isLoading) updateLive2DModelUI(info);
    else await l2d.loadModel(index);
    if (request !== selection) return;
    l2d.setActive(canPlay());
    syncSettingsScope();
  }

  async function switchToSpine(index: number) {
    const request = ++selection;
    activeEngine = 'spine';
    localStorage.setItem(ENGINE_STORAGE_KEY, 'spine');
    localStorage.setItem(SPINE_INDEX_STORAGE_KEY, String(index));
    player?.suspend();
    updateStageHosts();
    syncSettingsScope();
    const sp = await ensureSpinePlayer();
    if (request !== selection || !active || isGalleryRoute()) return;
    const info = sp.getModelInfo();
    if (info?.index === index && !sp.isLoading) updateSpineModelUI(info);
    else await sp.loadModel(index);
    if (request !== selection) return;
    sp.setActive(canPlay());
    syncSettingsScope();
  }

  async function updateSharedSettings(patch: {
    stageSize?: 'sm' | 'md' | 'lg';
    resolutionScale?: 1 | 1.5 | 2;
    antialias?: boolean;
  }) {
    if (activeEngine === 'live2d') {
      if (player) await player.updateRenderSettings(patch);
      if (spinePlayer) await spinePlayer.updateRenderSettings(patch);
    } else {
      if (spinePlayer) await spinePlayer.updateRenderSettings(patch);
      if (player) await player.updateRenderSettings(patch);
    }
  }

  async function enableL2D() {
    const root = getRoot();
    if (!root) return;
    active = true;
    syncToggleBtn();
    root.removeAttribute('hidden');
    localStorage.setItem(STORAGE_KEY, '1');

    const targetEngine = localStorage.getItem(ENGINE_STORAGE_KEY) === 'spine' ? 'spine' : 'live2d';
    const loading = document.getElementById('l2d-loading');
    loading?.removeAttribute('hidden');
    try {
      setDocked(false);
      if (targetEngine === 'spine') await switchToSpine(readStoredSpineIndex());
      else await switchToLive2D(readStoredLive2DIndex());
      if (activeEngine === targetEngine) loading?.setAttribute('hidden', '');
    } catch (err) {
      console.error(`${targetEngine === 'spine' ? 'Spine' : 'Live2D'} 初始化失败:`, err);
      active = false;
      syncToggleBtn();
      root.setAttribute('hidden', '');
      localStorage.setItem(STORAGE_KEY, '0');
      showToast(
        targetEngine === 'spine'
          ? 'Spine 运行时初始化失败，请确认网络或 assets/spine 资源是否就绪。'
          : 'Live2D 运行时初始化失败，请确认网络或 assets/l2d 资源是否就绪。'
      );
    }
  }

  function disableL2D() {
    selection++;
    active = false;
    syncToggleBtn();
    localStorage.setItem(STORAGE_KEY, '0');
    closeAllPanels();
    player?.setActive(false);
    spinePlayer?.setActive(false);
    getRoot()?.setAttribute('hidden', '');

    // Docking or visiting the gallery only pauses the widget. An explicit
    // opt-out should also release both renderers, even during a slow import.
    void initPromise?.then(instance => {
      if (active || instance !== player) return;
      instance.destroy();
      delete win.__l2dPlayer;
      player = null;
      initPromise = null;
    }, () => {});
    void spineInitPromise?.then(instance => {
      if (active || instance !== spinePlayer) return;
      instance.destroy();
      delete win.__spinePlayer;
      spinePlayer = null;
      spineInitPromise = null;
    }, () => {});
  }

  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    if (target.closest('#l2d-fullscreen-btn')) {
      const engine = activeEngine;
      const modelIndex =
        engine === 'spine'
          ? spinePlayer?.getModelInfo()?.index ?? readStoredSpineIndex()
          : player?.getModelInfo()?.index ?? readStoredLive2DIndex();
      const model = engine === 'live2d' ? live2dEntries[modelIndex].id : String(modelIndex);
      const params = new URLSearchParams({ engine, model });
      closeAllPanels();
      void navigate(`/gallery/?${params.toString()}`);
      return;
    }

    if (target.closest('#l2d-picker-btn')) {
      const picker = document.getElementById('l2d-picker');
      if (!picker) return;
      const willOpen = picker.hasAttribute('hidden');
      closeAllPanels();
      if (willOpen) {
        ensureLive2DListBuilt();
        setPickerTab(activeEngine);
        const current = (activeEngine === 'spine' ? spinePlayer : player)?.getModelInfo();
        if (current) markActiveModelItem(activeEngine, current.index);
        picker.removeAttribute('hidden');
        watchIcons();
        syncPanelButtons();
        window.setTimeout(() => document.getElementById('l2d-search')?.focus(), 20);
      }
      return;
    }

    if (target.closest('#l2d-picker-close')) {
      closeAllPanels();
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-l2d-tab]');
    if (tabBtn) {
      const tab = tabBtn.dataset.l2dTab;
      if (tab === 'live2d' || tab === 'spine') {
        ensureSpineListBuilt();
        if (tab === 'live2d') ensureLive2DListBuilt();
        setPickerTab(tab);
      }
      return;
    }

    const itemBtn = target.closest<HTMLElement>('#l2d-list .l2d-item');
    if (itemBtn) {
      const idx = Number(itemBtn.dataset.index);
      const kind = itemBtn.dataset.kind;
      if (Number.isInteger(idx) && (kind === 'spine' || kind === 'live2d')) {
        const task = kind === 'spine' ? switchToSpine(idx) : switchToLive2D(idx);
        void task.catch((err) => {
          console.error('模型切换失败:', err);
          if (active && activeEngine === kind) {
            document.getElementById('l2d-loading')?.setAttribute('hidden', '');
            showToast('模型运行库加载失败，请重新选择模型。');
          }
        });
        closeAllPanels();
      }
      return;
    }

    if (target.closest('#l2d-motion-btn')) {
      const panel = document.getElementById('l2d-motion-panel');
      if (!panel) return;
      const willOpen = panel.hasAttribute('hidden');
      closeAllPanels();
      if (willOpen) {
        panel.removeAttribute('hidden');
        syncPanelButtons();
      }
      return;
    }

    if (target.closest('#l2d-motion-close')) {
      closeAllPanels();
      return;
    }

    if (target.closest('#l2d-motion-random')) {
      if (activeEngine === 'spine') {
        spinePlayer?.playRandomAnimation();
      } else {
        void player?.playRandomMotion();
      }
      return;
    }

    const motionBtn = target.closest<HTMLElement>('#l2d-motion-list .l2d-motion-item');
    if (motionBtn) {
      const spineAnim = motionBtn.dataset.spineAnim;
      if (spineAnim !== undefined) {
        spinePlayer?.playAnimation(spineAnim);
        return;
      }
      const group = motionBtn.dataset.group;
      const idx = Number(motionBtn.dataset.index);
      if (player && group && Number.isFinite(idx)) {
        void player.playMotion(group, idx, true);
      }
      return;
    }

    const exprBtn = target.closest<HTMLElement>('#l2d-motion-list .l2d-expr-item');
    if (exprBtn && player) {
      const idx = Number(exprBtn.dataset.exprIndex);
      if (Number.isFinite(idx)) {
        void player.setExpression(idx);
        document.getElementById('l2d-motion-list')?.querySelectorAll<HTMLElement>('.l2d-expr-item').forEach((row) => {
          row.classList.toggle('is-active', Number(row.dataset.exprIndex) === idx);
        });
      }
      return;
    }

    const skinBtn = target.closest<HTMLElement>('#l2d-motion-list .l2d-spine-skin-item');
    if (skinBtn && spinePlayer) {
      const skin = skinBtn.dataset.spineSkin;
      if (skin && spinePlayer.setSkin(skin)) {
        document.getElementById('l2d-motion-list')?.querySelectorAll<HTMLElement>('.l2d-spine-skin-item').forEach((row) => {
          row.classList.toggle('is-active', row.dataset.spineSkin === skin);
        });
      }
      return;
    }

    if (target.closest('#l2d-costume-btn')) {
      if (activeEngine === 'spine' && spinePlayer) {
        if (spinePlayer.nextSkin()) {
          const info = spinePlayer.getModelInfo();
          if (info) {
            document.querySelectorAll<HTMLElement>('.l2d-spine-skin-item').forEach((row) => {
              row.classList.toggle('is-active', row.dataset.spineSkin === info.currentSkin);
            });
          }
        }
      } else {
        void player?.nextCostume();
      }
      return;
    }

    if (target.closest('#l2d-reset-btn')) {
      if (activeEngine === 'spine') spinePlayer?.resetTransform();
      else player?.resetTransform();
      return;
    }

    if (target.closest('#l2d-settings-btn')) {
      const panel = document.getElementById('l2d-settings-panel');
      if (!panel) return;
      const willOpen = panel.hasAttribute('hidden');
      closeAllPanels();
      if (willOpen) {
        panel.removeAttribute('hidden');
        syncSettingsScope();
        syncPanelButtons();
      }
      return;
    }

    if (target.closest('#l2d-settings-close')) {
      closeAllPanels();
      return;
    }

    if (target.closest('#l2d-settings-reset')) {
      if (activeEngine === 'spine' && spinePlayer) {
        const info = spinePlayer.getModelInfo();
        const defEntry = info ? spineEntries[info.index] : undefined;
        void spinePlayer.updateRenderSettings({
          speed: 1,
          loop: true,
          pma: typeof defEntry?.pma === 'boolean' ? defEntry.pma : true,
          defaultMix: 0.2,
          showBackground: true,
          resolutionScale: 1.5,
          antialias: true,
          stageSize: 'md',
        });
        if (player) {
          void player.updateRenderSettings({
            resolutionScale: 1.5,
            antialias: true,
            stageSize: 'md',
          });
        }
      } else if (player) {
        void updateSharedSettings({
          resolutionScale: 1.5,
          antialias: true,
          stageSize: 'md',
        });
        void player.updateRenderSettings({
          textureLod: 'half',
          maxAnisotropy: 2,
          mouseFollow: true,
          showHitAreas: false,
        });
      }
      return;
    }

    const stageBtn = target.closest<HTMLElement>('[data-l2d-stage]');
    if (stageBtn) {
      const sz = stageBtn.dataset.l2dStage as 'sm' | 'md' | 'lg' | undefined;
      if (sz) void updateSharedSettings({ stageSize: sz });
      return;
    }

    const scaleBtn = target.closest<HTMLElement>('[data-l2d-scale]');
    if (scaleBtn) {
      const s = Number(scaleBtn.dataset.l2dScale);
      if (s === 1 || s === 1.5 || s === 2) {
        void updateSharedSettings({ resolutionScale: s });
      }
      return;
    }

    const aaBtn = target.closest<HTMLElement>('[data-l2d-aa]');
    if (aaBtn) {
      void updateSharedSettings({ antialias: aaBtn.dataset.l2dAa === '1' });
      return;
    }

    const followBtn = target.closest<HTMLElement>('[data-l2d-follow]');
    if (followBtn && player) {
      void player.updateRenderSettings({ mouseFollow: followBtn.dataset.l2dFollow === '1' });
      return;
    }

    const hitAreaBtn = target.closest<HTMLElement>('[data-l2d-hitarea]');
    if (hitAreaBtn && player) {
      void player.updateRenderSettings({ showHitAreas: hitAreaBtn.dataset.l2dHitarea === '1' });
      return;
    }

    const presetBtn = target.closest<HTMLElement>('[data-l2d-preset]');
    if (presetBtn && player) {
      const preset = presetBtn.dataset.l2dPreset;
      if (preset === 'eco' || preset === 'balanced' || preset === 'high') {
        void player.applyPreset(preset).then(() => {
          if (player && spinePlayer) {
            const s = player.getRenderSettings();
            void spinePlayer.updateRenderSettings({
              resolutionScale: s.resolutionScale,
              antialias: s.antialias,
            });
          }
        });
      }
      return;
    }

    const lodBtn = target.closest<HTMLElement>('[data-l2d-lod]');
    if (lodBtn && player) {
      const lod = lodBtn.dataset.l2dLod as 'quarter' | 'half' | 'full' | undefined;
      if (lod) void player.updateRenderSettings({ textureLod: lod });
      return;
    }

    const anisoBtn = target.closest<HTMLElement>('[data-l2d-aniso]');
    if (anisoBtn && player) {
      const a = Number(anisoBtn.dataset.l2dAniso);
      if (a === 1 || a === 2 || a === 4) {
        void player.updateRenderSettings({ maxAnisotropy: a });
      }
      return;
    }

    const spSpeedBtn = target.closest<HTMLElement>('[data-spine-speed]');
    if (spSpeedBtn && spinePlayer) {
      const v = Number(spSpeedBtn.dataset.spineSpeed);
      if (v === 0.5 || v === 1 || v === 1.5 || v === 2) {
        void spinePlayer.updateRenderSettings({ speed: v });
      }
      return;
    }

    const spLoopBtn = target.closest<HTMLElement>('[data-spine-loop]');
    if (spLoopBtn && spinePlayer) {
      void spinePlayer.updateRenderSettings({ loop: spLoopBtn.dataset.spineLoop === '1' });
      return;
    }

    const spPmaBtn = target.closest<HTMLElement>('[data-spine-pma]');
    if (spPmaBtn && spinePlayer) {
      void spinePlayer.updateRenderSettings({ pma: spPmaBtn.dataset.spinePma === '1' });
      return;
    }

    const spMixBtn = target.closest<HTMLElement>('[data-spine-mix]');
    if (spMixBtn && spinePlayer) {
      const v = Number(spMixBtn.dataset.spineMix);
      if (v === 0 || v === 0.2 || v === 0.4) {
        void spinePlayer.updateRenderSettings({ defaultMix: v });
      }
      return;
    }

    const spBgBtn = target.closest<HTMLElement>('[data-spine-bg]');
    if (spBgBtn && spinePlayer) {
      void spinePlayer.updateRenderSettings({ showBackground: spBgBtn.dataset.spineBg === '1' });
      return;
    }

    if (target.closest('#l2d-dock-btn')) {
      setDocked(true);
      return;
    }

    if (target.closest('#l2d-dock-pill')) {
      setDocked(false);
    }
  });

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement) || target.id !== 'l2d-search') return;
    filterModelList();
  });

  document.addEventListener('change', (e) => {
    if (e.target instanceof HTMLSelectElement && e.target.id === 'l2d-group') filterModelList();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllPanels();
    }
  });

  async function syncWidgetOnRoute() {
    const onGallery = isGalleryRoute();
    const leftGallery = wasOnGallery && !onGallery;
    wasOnGallery = onGallery;
    syncToggleBtn();

    const root = getRoot();
    if (onGallery) {
      selection++;
      closeAllPanels();
      player?.suspend();
      spinePlayer?.suspend();
      root?.setAttribute('hidden', '');
      return;
    }

    if (localStorage.getItem(STORAGE_KEY) !== '1') return;

    if (!document.getElementById('l2d-picker')?.hidden) watchIcons();
    if (leftGallery) {
      const shared = readSharedRenderSettings();
      const l2dInteraction = readLive2DInteractionSettings();
      if (player && (shared || l2dInteraction)) {
        await player.updateRenderSettings({
          ...(shared || {}),
          ...(l2dInteraction || {}),
        });
      }
      if (spinePlayer && shared) {
        await spinePlayer.updateRenderSettings(shared);
      }
      if (isGalleryRoute() || localStorage.getItem(STORAGE_KEY) !== '1') return;
    }

    if (!active || !root || root.hasAttribute('hidden') || leftGallery) {
      await enableL2D();
    }
  }

  return { syncWidgetOnRoute, disableL2D, prepareGalleryTransition };
}
