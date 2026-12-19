export type NavIcon = 'home' | 'archive' | 'tag' | 'film' | 'compass' | 'user' | 'gallery';

export interface NavItem {
  title: string;
  en: string;
  href: string;
  icon: NavIcon;
}

// Explicit dev modes use the same-origin Vite middleware. Keep legacy direct CDN URLs.
const useRemoteInDev = !import.meta.env.PUBLIC_ASSET_DEV_MODE && import.meta.env.PUBLIC_ASSET_USE_REMOTE_IN_DEV === '1';
const rawAssetBaseUrl =
  import.meta.env.DEV && !useRemoteInDev
    ? ''
    : import.meta.env.PUBLIC_ASSET_BASE_URL || '';

export const SITE = {
  title: 'Wdream',
  subtitle: '开发笔记与个人博客',
  description: "The Sky's The Limit.",
  avatar: '/images/avatar.jpg',
  avatarSrcset: '/images/avatar-152.webp 152w, /images/avatar.jpg 382w',
  avatarDesc: '(❁´◡`❁)',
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
    { title: '标签', en: 'TAGS', href: '/tags/', icon: 'tag' },
    { title: 'ACG', en: 'BANGUMI', href: '/acg/', icon: 'film' },
    { title: '工具箱', en: 'TOOLS', href: '/support/', icon: 'compass' },
    { title: '关于我', en: 'ABOUT', href: '/about/', icon: 'user' },
    { title: '展馆', en: 'GALLERY', href: '/gallery/', icon: 'gallery' },
  ] satisfies NavItem[],
};

export function resolveExternalAsset(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return SITE.assetBaseUrl ? `${SITE.assetBaseUrl}${normalized}` : normalized;
}
