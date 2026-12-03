/**
 * 服务端在拿不到公网域名（例如反向代理只给了内网地址）时，
 * 图片链接会退化成相对路径 /i/xxx。复制给外部使用时补全为当前站点地址。
 */
export function withOrigin(text: string) {
  if (typeof window === 'undefined') return text;
  return text.replace(/(^|[^\w/])\/i\//g, (_match, prefix: string) => `${prefix}${window.location.origin}/i/`);
}
