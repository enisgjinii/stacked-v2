import type { Charm } from '../types/database';

export const IMAGE_PLACEHOLDER_SRC = '/images/logo.png';

function normalizeThumbnailPath(url: string) {
  try {
    return new URL(url, 'https://stacked.local').pathname;
  } catch {
    return url;
  }
}

export function hasCharmThumbnail(thumbnailUrl?: string | null) {
  if (typeof thumbnailUrl !== 'string') {
    return false;
  }

  const normalized = thumbnailUrl.trim();
  if (!normalized) {
    return false;
  }

  return normalizeThumbnailPath(normalized) !== IMAGE_PLACEHOLDER_SRC;
}

export function hasCharmModel(modelUrl?: string | null) {
  if (typeof modelUrl !== 'string') {
    return false;
  }

  return modelUrl.trim().length > 0;
}

export function sortCharmsForDisplay(charms: Charm[]) {
  return [...charms].sort((left, right) => {
    const leftHasImage = hasCharmThumbnail(left.thumbnail_url);
    const rightHasImage = hasCharmThumbnail(right.thumbnail_url);

    if (leftHasImage !== rightHasImage) {
      return leftHasImage ? -1 : 1;
    }

    return left.name.localeCompare(right.name);
  });
}
