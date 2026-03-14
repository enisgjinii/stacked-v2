export const CONFIGURATOR_HIDDEN_TAG = 'stacked:hidden-configurator';

function normalizeTag(tag: string) {
  return tag.trim().toLowerCase();
}

export function readTagList(tags: string | string[] | null | undefined): string[] {
  if (Array.isArray(tags)) {
    return tags
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  if (typeof tags !== 'string') {
    return [];
  }

  return tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function hasConfiguratorHiddenTag(tags: string | string[] | null | undefined) {
  return readTagList(tags).some((tag) => normalizeTag(tag) === CONFIGURATOR_HIDDEN_TAG);
}

export function toggleConfiguratorHiddenTag(
  tags: string | string[] | null | undefined,
  hidden: boolean,
) {
  const nextTags = readTagList(tags);
  const hiddenTagIndex = nextTags.findIndex((tag) => normalizeTag(tag) === CONFIGURATOR_HIDDEN_TAG);

  if (hidden && hiddenTagIndex === -1) {
    nextTags.push(CONFIGURATOR_HIDDEN_TAG);
  }

  if (!hidden && hiddenTagIndex >= 0) {
    nextTags.splice(hiddenTagIndex, 1);
  }

  return nextTags;
}
