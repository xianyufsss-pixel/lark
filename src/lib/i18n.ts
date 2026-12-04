import { cookies } from 'next/headers';
import { LANG_COOKIE, dictOf, type Dict, type Lang } from './i18n-shared';

export { LANG_COOKIE, dictOf, fill } from './i18n-shared';
export type { Dict, Lang } from './i18n-shared';

export async function getLang(): Promise<Lang> {
  const store = await cookies();
  return store.get(LANG_COOKIE)?.value === 'en' ? 'en' : 'zh';
}

/** 服务端一次性拿语言与文案 */
export async function getI18n(): Promise<{ lang: Lang; t: Dict }> {
  const lang = await getLang();
  return { lang, t: dictOf(lang) };
}
