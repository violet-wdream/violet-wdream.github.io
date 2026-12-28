/** @param {string | string[]} [value] */
export function postTags(value = []) {
  const tags = new Set((Array.isArray(value) ? value : [value]).map(tag => tag.trim()).filter(Boolean));
  const visible = [...tags].filter(tag => tag.toLowerCase() !== 'private');
  return { tags: visible, private: visible.length !== tags.size };
}
