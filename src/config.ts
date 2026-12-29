import type { Category } from './utils/acg';

export type NavIcon = 'home' | 'archive' | 'film' | 'compass' | 'user' | 'gallery';

export interface NavItem {
  title: string;
  en: string;
  href: string;
  icon: NavIcon;
}

// Explicit dev modes use the same-origin Vite middleware. Keep legacy direct CDN URLs.
const useRemoteInDev = !import.meta.env?.PUBLIC_ASSET_DEV_MODE && import.meta.env?.PUBLIC_ASSET_USE_REMOTE_IN_DEV === '1';
const rawAssetBaseUrl =
  import.meta.env?.DEV && !useRemoteInDev
    ? ''
    : import.meta.env?.PUBLIC_ASSET_BASE_URL || '';

export const SITE = {
  title: 'Wdream',
  subtitle: '开发笔记与个人博客',
  description: "The Sky's The Limit.",
  avatar: '/images/avatar.jpg',
  avatarSrcset: '/images/avatar-152.webp 152w, /images/avatar.jpg 382w',
  avatarDesc: '(❁´◡`❁)',
  learning: [
    '图灵完备 Turing Complete',
    'Unity 2D 开发',
    '专业课程：计算机网络 / 操作系统 / 概率论 / 计算机系统基础',
  ],
  url: 'https://wdream.site',
  assetBaseUrl: rawAssetBaseUrl.replace(/\/$/, ''),
  comments: {
    provider: 'giscus' as const,
    repo: 'violet-wdream/violet-wdream.github.io',
    repoId: 'R_kgDONAkPDw',
    category: 'Announcements',
    categoryId: 'DIC_kwDONAkPD84DNbCB',
    mapping: 'pathname' as const,
    strict: '0' as const,
    reactionsEnabled: '1' as const,
    emitMetadata: '0' as const,
    inputPosition: 'top' as const,
    lang: 'zh-CN' as const,
    darkTheme: 'noborder_dark' as const,
    lightTheme: 'noborder_light' as const,
  },
  social: {
    live2dhub: 'https://live2dhub.com/u/twistzz/summary',
    github: 'https://github.com/violet-wdream',
    bilibili: 'https://space.bilibili.com/439305206',
    qq: '2654887279',
  },
  nav: [
    { title: '首页', en: 'HOME', href: '/', icon: 'home' },
    { title: '文章', en: 'POSTS', href: '/archive/', icon: 'archive' },
    { title: 'ACG', en: 'BANGUMI', href: '/acg/', icon: 'film' },
    { title: '工具箱', en: 'TOOLS', href: '/support/', icon: 'compass' },
    { title: '关于我', en: 'ABOUT', href: '/about/', icon: 'user' },
    { title: '展馆', en: 'GALLERY', href: '/gallery/', icon: 'gallery' },
  ] satisfies NavItem[],

  // 首页各栏。title 和 watermark 为 null 时使用上方导航的中文名和英文名。
  home: {
    hero: {
      watermark: null, // null 使用大写站名
      scrollText: 'SCROLL',
      shortcuts: [
        { title: '文章索引', href: '/archive/#index' },
        { title: '关于我', href: '/about/' },
      ],
      // 四个动画入口对应的栏目，入口名称跟随下面各栏的 title。
      entries: { book: 'archive', film: 'acg', helix: 'gallery', sphere: 'support' },
    },
    archive: {
      title: '文章归档',
      watermark: null,
      action: '全部文章',
      recentTitle: '最新文章',
      topicsTitle: '主题索引',
      tagsTitle: '标签索引',
      postLimit: 5,
      tagLimit: 6, // 超过 6 个时自动换成可换行的标签列表
    },
    acg: {
      title: 'ACG 档案',
      watermark: 'ACG',
      action: '全部档案',
      // 按顺序展示，每类取一条收藏。删除某项只影响首页。
      categories: ['anim', 'game', 'music', 'book', 'real'],
    },
    support: {
      title: null,
      watermark: null,
      action: '全部工具',
      limitPerGroup: null, // null 展示 src/data/tools.ts 中所有标为 featured 的工具
    },
    about: {
      title: null,
      watermark: null,
      action: '完整简介',
      learningTitle: '正在学习',
      socialLinks: [
        { key: 'github', title: 'GitHub' },
        { key: 'live2dhub', title: 'Live2Dhub' },
        { key: 'bilibili', title: 'B站' },
      ],
    },
    gallery: {
      title: '模型展馆',
      watermark: null,
      action: '进入展馆',
      groups: { Azurlane: '碧蓝航线', GirlsFrontline: '少女前线', Arknights: '明日方舟' },
      // id 取自 src/data 下的 live2d-models.json 或 spine-models.json，第一项为默认预览。
      // Live2D 可选 scale（缩放）和 offsetY（相对于模型高度的偏移，负值向上）。
      picks: [
        { engine: 'live2d', id: 'Violet', offsetY: -0.23 },
        { engine: 'spine', id: 'wisdel' },
        { engine: 'live2d', id: 'HK416-1-normal' },
        { engine: 'live2d', id: 'mingshi', scale: 0.84, offsetY: -0.09 },
        { engine: 'spine', id: 'yanusi_4' },
        { engine: 'live2d', id: 'g36c_1202' },
      ],
    },
  } satisfies HomeSettings,
};

export type HomeSection = Exclude<keyof HomeSettings, 'hero'>;
type Panel = { title: string | null; watermark: string | null; action: string };
type PickedModel =
  | { engine: 'live2d'; id: string; scale?: number; offsetY?: number }
  | { engine: 'spine'; id: string };

export interface HomeSettings {
  hero: {
    watermark: string | null;
    scrollText: string;
    shortcuts: { title: string; href: string }[];
    entries: Record<'book' | 'film' | 'helix' | 'sphere', HomeSection>;
  };
  archive: Panel & {
    recentTitle: string;
    topicsTitle: string;
    tagsTitle: string;
    postLimit: number;
    tagLimit: number;
  };
  acg: Panel & { categories: Category['key'][] };
  support: Panel & { limitPerGroup: number | null };
  about: Panel & {
    learningTitle: string;
    socialLinks: { key: 'github' | 'live2dhub' | 'bilibili'; title: string }[];
  };
  gallery: Panel & { groups: Record<string, string>; picks: PickedModel[] };
}

export function homeSection(id: HomeSection) {
  const index = SITE.nav.findIndex(entry => entry.href === `/${id}/`);
  const entry = SITE.nav[index];
  if (!entry) throw new Error(`Missing home navigation entry: ${id}`);
  const panel = SITE.home[id];
  return {
    href: entry.href, en: entry.en, number: String(index + 1).padStart(2, '0'),
    title: panel.title ?? entry.title,
    watermark: panel.watermark ?? entry.en,
    action: panel.action,
  };
}

export function resolveExternalAsset(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return SITE.assetBaseUrl ? `${SITE.assetBaseUrl}${normalized}` : normalized;
}
