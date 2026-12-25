/** Match the displayed label, original catalog text and stable English-ish asset ID.
 * Arabic vowel marks, common alef variants and separators never block discovery. */
function fold(text: string): string {
  return text.normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ـ/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

interface SearchItem { id: string; name: string; desc?: string }

/** Preserve objects and catalog ordering, including extension drag metadata. */
export function filterTransitionResources<T extends SearchItem>(
  items: T[], query: string, translate: (name: string) => string,
): T[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return items;
  return items.filter((item) => {
    const searchable = fold([item.id, item.name, translate(item.name),
      item.desc ?? '', item.desc ? translate(item.desc) : ''].join(' '));
    return words.every((word) => searchable.includes(word));
  });
}
