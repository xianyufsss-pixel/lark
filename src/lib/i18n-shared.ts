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

/** 认证页（登录 / 注册 / 找回 / 重置）双语文案 */
export const authDict = {
  zh: {
    welcome: '欢迎回来',
    welcomeDesc: '登录后管理你的图片与存储。',
    create: '创建账号',
    createDesc: '注册后即可获得默认存储空间。',
    tabLogin: '登录',
    tabRegister: '注册',
    nickname: '昵称',
    nicknamePh: '怎么称呼你',
    email: '邮箱',
    password: '密码',
    pwdPhRegister: '至少 8 位',
    pwdPhLogin: '••••••••',
    emailCode: '邮箱验证码',
    codePh: '6 位数字',
    sendCode: '获取验证码',
    sending: '发送中',
    resend: '{s}s',
    forgot: '忘记密码？',
    loginBtn: '登录',
    createBtn: '创建账号',
    processing: '处理中',
    noRegister: '本站未开放注册，如需账号请联系管理员。',
    selfHosted: '自托管图床',
    brandTitleA: '图片，应该',
    brandTitleB: '握在自己手里。',
    brandDesc: '自建的图床与云端相册。图片存进自己的服务器或对象存储，链接稳定、格式可控，不再担心哪天公共图床突然关停。',
    features: ['多存储驱动', '参数化裁剪', '分享与防盗链', '开放 API'],
    brandFooter: '基于 Next.js 构建 · 数据完全本地化',
    errEmail: '请先填写邮箱',
    errSend: '发送失败',
    errNetwork: '网络异常，请稍后重试',
    errOperation: '操作失败，请重试',
    errVerify: '验证失败，请重试',
    // 两步验证
    twoFaTitle: '两步验证',
    twoFaDesc: '请输入验证器 App 中的 6 位动态码。',
    twoFaCode: '动态验证码',
    twoFaHint: '也可输入备用码（XXXX-XXXX）。验证器时间不准会导致失败。',
    twoFaSubmit: '验证并登录',
    twoFaVerifying: '验证中',
    twoFaBack: '返回重新登录',
    // 找回密码
    forgotTitle: '找回密码',
    forgotDesc: '输入注册邮箱，我们会发送一封重置密码的邮件。',
    forgotPh: 'you@example.com',
    forgotSubmit: '发送重置链接',
    forgotSending: '发送中',
    forgotSent: '重置链接已发送，请查收邮箱。',
    backLogin: '返回登录',
    // 重置密码
    resetTitle: '重置密码',
    resetDesc: '为你的账号设置新密码。',
    newPwd: '新密码',
    confirmPwd: '确认密码',
    confirmPh: '再输入一次',
    resetSubmit: '重置密码',
    resetDone: '密码已重置，请使用新密码登录。',
    resetInvalid: '重置链接无效或已过期',
    resetMismatch: '两次输入的密码不一致',
  },
  en: {
    welcome: 'Welcome back',
    welcomeDesc: 'Sign in to manage your images and storage.',
    create: 'Create account',
    createDesc: 'Get a default storage space after sign up.',
    tabLogin: 'Sign in',
    tabRegister: 'Sign up',
    nickname: 'Nickname',
    nicknamePh: 'What should we call you',
    email: 'Email',
    password: 'Password',
    pwdPhRegister: 'At least 8 characters',
    pwdPhLogin: '••••••••',
    emailCode: 'Email code',
    codePh: '6 digits',
    sendCode: 'Send code',
    sending: 'Sending',
    resend: '{s}s',
    forgot: 'Forgot password?',
    loginBtn: 'Sign in',
    createBtn: 'Create account',
    processing: 'Working',
    noRegister: 'Registration is closed. Contact the admin if you need an account.',
    selfHosted: 'Self-hosted image host',
    brandTitleA: 'Your images',
    brandTitleB: 'in your hands.',
    brandDesc: 'A self-hosted image host and cloud album. Store images on your own server or object storage — stable links, controllable formats, no more worrying about a public host shutting down.',
    features: ['Multiple storage drivers', 'On-the-fly resizing', 'Sharing & hotlink protection', 'Open API'],
    brandFooter: 'Built with Next.js · Your data stays local',
    errEmail: 'Enter your email first',
    errSend: 'Failed to send',
    errNetwork: 'Network error, please try again',
    errOperation: 'Failed, please try again',
    errVerify: 'Verification failed, please retry',
    twoFaTitle: 'Two-factor authentication',
    twoFaDesc: 'Enter the 6-digit code from your authenticator app.',
    twoFaCode: 'Verification code',
    twoFaHint: 'A backup code (XXXX-XXXX) also works. An inaccurate device clock may cause failures.',
    twoFaSubmit: 'Verify & sign in',
    twoFaVerifying: 'Verifying',
    twoFaBack: 'Back to sign in',
    forgotTitle: 'Forgot password',
    forgotDesc: 'Enter your registered email and we will send a reset link.',
    forgotPh: 'you@example.com',
    forgotSubmit: 'Send reset link',
    forgotSending: 'Sending',
    forgotSent: 'Reset link sent, please check your inbox.',
    backLogin: 'Back to sign in',
    resetTitle: 'Reset password',
    resetDesc: 'Set a new password for your account.',
    newPwd: 'New password',
    confirmPwd: 'Confirm password',
    confirmPh: 'Enter it again',
    resetSubmit: 'Reset password',
    resetDone: 'Password reset. Sign in with your new password.',
    resetInvalid: 'Reset link is invalid or expired',
    resetMismatch: 'Passwords do not match',
  },
};

export type AuthDict = Record<Exclude<keyof typeof authDict.zh, 'features'>, string> & {
  features: string[];
};
