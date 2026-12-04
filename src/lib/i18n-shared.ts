export type Lang = 'zh' | 'en';

export const LANG_COOKIE = 'lark_lang';

export type Dict = {
  nav_home: string;
  nav_explore: string;
  nav_docs: string;
  login: string;
  register: string;
  console: string;
  footer_slogan: string;
  footer_explore: string;
  footer_api: string;
  footer_upload: string;
  copyright: string;
  hero_tagline: string;
  hero_stats: string;
  hero_explore: string;
  hero_upload: string;
  hero_center: string;
  ex_title: string;
  ex_stats: string;
  ex_search: string;
  ex_new: string;
  ex_random: string;
  ex_tags: string;
  ex_all: string;
  ex_clear: string;
  ex_empty: string;
  ex_empty_hint: string;
  ex_refresh: string;
  ex_upload: string;
  up_title: string;
  up_subtitle: string;
  up_drop: string;
  up_hint: string;
  up_closed_title: string;
  up_closed_hint: string;
};

const zh: Dict = {
  nav_home: '首页',
  nav_explore: '广场',
  nav_docs: '接口',
  login: '登录',
  register: '免费注册',
  console: '控制台',
  footer_slogan: '图片握在自己手里',
  footer_explore: '广场',
  footer_api: '接口文档',
  footer_upload: '临时上传',
  copyright: '版权所有',
  hero_tagline: '你的云端相册',
  hero_stats: '本站已托管 {photos} 张图片，共占用储存 {bytes}',
  hero_explore: '探索广场',
  hero_upload: '立刻上传',
  hero_center: '用户中心',
  ex_title: '广场',
  ex_stats: '{photos} 张 · {authors} 位创作者',
  ex_search: '搜索标题、标签或作者',
  ex_new: '最新',
  ex_random: '随机',
  ex_tags: '热门标签',
  ex_all: '全部',
  ex_clear: '清除',
  ex_empty: '这里还没有图片',
  ex_empty_hint: '换个关键词试试，或者先去上传几张。',
  ex_refresh: '刷新',
  ex_upload: '上传',
  up_title: '临时上传',
  up_subtitle: '无需注册，传完即可拿到直链',
  up_drop: '把图片拖到这里',
  up_hint: '或点击选择文件',
  up_closed_title: '本站未开放游客上传',
  up_closed_hint: '管理员可以在「后台 → 设置 → 游客上传」中开启。登录后仍可正常使用全部功能。',
};

const en: Dict = {
  nav_home: 'Home',
  nav_explore: 'Explore',
  nav_docs: 'API',
  login: 'Sign in',
  register: 'Sign up',
  console: 'Dashboard',
  footer_slogan: 'Your images, your servers',
  footer_explore: 'Explore',
  footer_api: 'API docs',
  footer_upload: 'Quick upload',
  copyright: '©',
  hero_tagline: 'Your photo cloud',
  hero_stats: '{photos} images hosted · {bytes} stored',
  hero_explore: 'Explore gallery',
  hero_upload: 'Upload now',
  hero_center: 'Account',
  ex_title: 'Explore',
  ex_stats: '{photos} images · {authors} creators',
  ex_search: 'Search title, tag or author',
  ex_new: 'Latest',
  ex_random: 'Random',
  ex_tags: 'Popular tags',
  ex_all: 'All',
  ex_clear: 'Clear',
  ex_empty: 'Nothing here yet',
  ex_empty_hint: 'Try another keyword, or upload a few images first.',
  ex_refresh: 'Refresh',
  ex_upload: 'Upload',
  up_title: 'Quick upload',
  up_subtitle: 'No account needed — get a direct link right away',
  up_drop: 'Drop images here',
  up_hint: 'or click to choose files',
  up_closed_title: 'Guest upload is disabled',
  up_closed_hint: 'An admin can enable it under Settings → Guest upload. Signing in still gives you full access.',
};

const DICT: Record<Lang, Dict> = { zh, en };

export function dictOf(lang: Lang): Dict {
  return DICT[lang] ?? zh;
}

/** 把 {name} 占位符替换成实际值 */
export function fill(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}
