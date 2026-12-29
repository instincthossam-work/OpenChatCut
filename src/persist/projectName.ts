// Auto-name new empty projects with a generated adjective/noun combination.
// The name is user-visible data (project cards, editor title, export filename),
// so it follows the UI language: Chinese for zh, Arabic for ar, English otherwise.
import type { Locale } from '../i18n/locale';

const ADJ_ZH = ['流光', '静默', '暖阳', '深蓝', '轻盈', '锋利', '柔和', '斑斓', '清冽', '灼热', '朦胧', '澄澈'];
const NOUN_ZH = ['序曲', '航迹', '棱镜', '潮汐', '织机', '回响', '飞羽', '砂丘', '苔原', '穹顶', '流域', '星图'];
const ADJ_AR = ['مشرق', 'هادئ', 'دافئ', 'عميق', 'خفيف', 'حاد', 'ناعم', 'زاهٍ', 'صافٍ', 'جريء', 'ضبابي', 'واضح'];
const NOUN_AR = ['افتتاحية', 'أثر', 'منشور', 'مدّ', 'نول', 'صدى', 'ريشة', 'كثيب', 'سهل', 'قبة', 'وادٍ', 'أطلس'];
const ADJ_EN = ['Bright', 'Silent', 'Warm', 'Deep', 'Light', 'Sharp', 'Soft', 'Vivid', 'Crisp', 'Bold', 'Misty', 'Clear'];
const NOUN_EN = ['Overture', 'Trail', 'Prism', 'Tide', 'Loom', 'Echo', 'Feather', 'Dune', 'Tundra', 'Dome', 'River', 'Atlas'];

/** Duplicated projects are stored as `[Copy] <name>` (duplicateProject),
 * with 工程 when the source meta is gone; show that prefix localized, like
 * default version names. User-chosen names pass through. */
export function displayProjectName(
  name: string,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const copy = name.match(/^\[Copy\] (.+)$/);
  if (!copy) return name;
  if (copy[1] === '工程') return t('[Copy] 工程');
  const inner = displayProjectName(copy[1]!, t);
  return t('[Copy] {name}', { name: inner });
}

export function randomProjectName(locale: Locale = 'zh', random: () => number = Math.random): string {
  const pick = (a: string[]) => a[Math.floor(random() * a.length)];
  if (locale === 'zh') return `${pick(ADJ_ZH)}${pick(NOUN_ZH)}`;
  if (locale === 'ar') return `${pick(NOUN_AR)} ${pick(ADJ_AR)}`;
  return `${pick(ADJ_EN)} ${pick(NOUN_EN)}`;
}
