export interface ModelResources {
  resolution?: string;
  sizeBytes?: number;
}

export const MODEL_RESOURCES_TITLE = '最大纹理分辨率 · 全部服装引用的本地资源总大小（去重）';

export function formatModelResources({ resolution, sizeBytes }: ModelResources) {
  return {
    resolution: resolution?.replace('x', '×') ?? '—',
    size: sizeBytes == null ? '—' : `${(sizeBytes / 1048576).toFixed(2)} MiB`,
  };
}
