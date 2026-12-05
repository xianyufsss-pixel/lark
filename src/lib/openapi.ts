/** OpenAPI 3.0 规范定义（云雀 Lark 开放接口） */

const jsonBody = (schema: object) => ({
  requestBody: {
    required: true,
    content: { 'application/json': { schema } },
  },
});

const okSchema = {
  type: 'object',
  properties: {
    status: { type: 'string', example: 'success' },
    message: { type: 'string' },
    data: { type: 'object' },
    time: { type: 'integer' },
  },
};

function op(summary: string, opts: Record<string, unknown> = {}) {
  return {
    summary,
    tags: [],
    security: [{ bearerAuth: [] }],
    responses: {
      '200': { description: '成功', content: { 'application/json': { schema: okSchema } } },
      '401': { description: '未授权' },
    },
    ...opts,
  };
}

const paths: Record<string, Record<string, unknown>> = {
  '/api/v2/upload': {
    post: op('上传图片（multipart/form-data，字段 file）', {
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file'],
              properties: {
                file: { type: 'string', format: 'binary', description: '图片文件' },
                album_id: { type: 'integer', description: '相册 ID' },
                folder_id: { type: 'integer', description: '文件夹 ID' },
                storage_id: { type: 'integer', description: '存储策略 ID' },
                is_public: { type: 'boolean', description: '是否公开' },
                tags: { type: 'string', description: '标签，逗号分隔' },
              },
            },
          },
        },
      },
    }),
  },
  '/api/v2/upload/chunk': {
    post: op('上传分片（字段 upload_id/index/total/chunk）'),
    get: op('查询已上传分片（?upload_id=xxx）'),
  },
  '/api/v2/upload/finish': {
    post: op('合并分片并完成上传', jsonBody({
      type: 'object',
      required: ['upload_id', 'filename', 'size', 'total'],
      properties: {
        upload_id: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'integer' },
        total: { type: 'integer' },
        storage_id: { type: 'integer' },
      },
    })),
  },
  '/api/v2/images': {
    get: op('图片列表（分页/筛选/排序）'),
    patch: op('批量移动到文件夹或相册', jsonBody({
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'integer' } }, folder_id: { type: 'integer' }, album_id: { type: 'integer' } },
    })),
    delete: op('批量删除/恢复/彻底删除', jsonBody({
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'integer' } }, restore: { type: 'boolean' }, force: { type: 'boolean' } },
    })),
  },
  '/api/v2/images/{id}': {
    get: op('图片详情'),
    patch: op('更新图片（重命名/相册/文件夹/公开/标签）', jsonBody({ type: 'object' })),
    delete: op('删除图片（?force=1 彻底删除）'),
  },
  '/api/v2/images/{id}/content': {
    put: op('替换图片文件（保留链接与相册）'),
  },
  '/api/v2/images/{id}/similar': {
    get: op('以图搜图：dHash 相似图片推荐'),
  },
  '/api/v2/images/smart-tags': {
    post: op('智能标签建议：分析主色调', jsonBody({ type: 'object', properties: { id: { type: 'integer' } } })),
  },
  '/api/v2/albums': { get: op('相册列表'), post: op('创建相册', jsonBody({ type: 'object' })) },
  '/api/v2/albums/{id}': { get: op('相册详情'), patch: op('更新相册'), delete: op('删除相册') },
  '/api/v2/shares': { get: op('分享列表'), post: op('创建分享', jsonBody({ type: 'object' })) },
  '/api/v2/shares/{id}': { patch: op('更新分享'), delete: op('删除分享') },
  '/api/v2/folders': {
    get: op('文件夹列表'),
    post: op('创建文件夹', jsonBody({ type: 'object', properties: { name: { type: 'string' }, parent_id: { type: 'integer' } } })),
    patch: op('重命名/移动文件夹'),
    delete: op('删除文件夹'),
  },
  '/api/v2/tokens': { get: op('API 令牌列表'), post: op('创建令牌', jsonBody({ type: 'object' })) },
  '/api/v2/tokens/{id}': { delete: op('删除令牌') },
  '/api/v2/storages': { get: op('我可用的存储策略') },
  '/api/v2/profile': { get: op('当前用户信息'), patch: op('更新资料', jsonBody({ type: 'object' })) },
  '/api/v2/profile/totp': { get: op('两步验证状态'), post: op('开启两步验证'), delete: op('关闭两步验证') },
  '/api/v2/profile/email': { post: op('更换邮箱', jsonBody({ type: 'object' })) },
  '/api/v2/explore': { get: op('图片广场列表（公开）', { security: [] }) },
  '/api/v2/explore/{id}/like': { post: op('点赞') },
  '/api/v2/explore/{id}/report': { post: op('举报', jsonBody({ type: 'object' })) },
  '/api/v2/download': { post: op('打包下载', jsonBody({ type: 'object' })) },
  '/api/v2/sign': { post: op('生成防盗链签名链接', jsonBody({ type: 'object' })) },
  '/api/v2/billing/plans': { get: op('套餐列表（公开）', { security: [] }) },
  '/api/v2/billing/orders': { get: op('我的订单'), post: op('下单', jsonBody({ type: 'object' })) },
  '/api/v2/billing/orders/pay': { post: op('支付订单', jsonBody({ type: 'object' })) },
  '/api/v2/billing/coupons/check': { post: op('校验优惠券', jsonBody({ type: 'object' })) },
  '/api/v2/tickets': { get: op('我的工单'), post: op('提交工单', jsonBody({ type: 'object' })) },
  '/api/v2/tickets/{id}': { get: op('工单详情') },
  '/api/v2/tickets/{id}/reply': { post: op('回复工单', jsonBody({ type: 'object' })) },
  '/api/v2/feedback': { post: op('提交意见反馈', jsonBody({ type: 'object' })) },
  '/api/v2/pages': { get: op('独立页面列表（公开）', { security: [] }) },
  '/api/v2/sms/send': { post: op('发送短信验证码', jsonBody({ type: 'object' })) },
  '/api/v2/sms/verify': { post: op('验证短信验证码', jsonBody({ type: 'object' })) },
  '/api/v1/upload': { post: op('Lsky v1 兼容上传', { security: [] }) },
  '/api/v1/profile': { get: op('Lsky v1 兼容用户信息') },
  '/api/v1/tokens': { post: op('Lsky v1 兼容换取令牌', { security: [] }) },
  '/api/v2/admin/stats': { get: op('后台统计数据') },
  '/api/v2/admin/users': { get: op('用户管理') },
  '/api/v2/admin/groups': { get: op('角色组管理') },
  '/api/v2/admin/storages': { get: op('存储管理') },
  '/api/v2/admin/storages/health': { get: op('存储健康巡检') },
  '/api/v2/admin/images/review': { post: op('批量审核图片') },
  '/api/v2/admin/backup': { get: op('导出备份') },
  '/api/v2/admin/logs': { get: op('审计日志') },
  '/api/v2/admin/ip-blocks': { get: op('IP 黑名单'), post: op('封禁 IP'), delete: op('解除封禁') },
  '/api/v2/admin/plans': { get: op('套餐管理') },
  '/api/v2/admin/orders': { get: op('订单管理'), patch: op('确认收款') },
  '/api/v2/admin/coupons': { get: op('优惠券管理'), post: op('创建优惠券') },
  '/api/v2/admin/tickets': { get: op('工单管理') },
  '/api/v2/admin/feedback': { get: op('反馈列表') },
  '/api/v2/admin/moderations': { get: op('违规记录列表（level=violation/all）'), post: op('处理违规：release / reject / delete') },
  '/api/v2/images/{id}/reprocess': { post: op('重新处理已有图片（缩放 / 格式 / 效果，另存新版本）') },
  '/api/pay/notify/epay': { get: op('易支付异步通知（MD5 验签）', { security: [] }), post: op('易支付异步通知（MD5 验签）', { security: [] }) },
  '/api/pay/notify/alipay': { post: op('支付宝异步通知（RSA2 验签）', { security: [] }) },
  '/api/pay/notify/stripe': { post: op('Stripe Webhook（签名验签）', { security: [] }) },
  // AI 能力
  '/api/v2/images/ai-tags': { post: op('AI 生成图片标签和描述（19 家服务商）'), get: op('读取图片的 AI 标签和描述') },
  '/api/v2/images/{id}/polish': { post: op('AI 图片润色（生成新图，原图保留）') },
  // 批量操作
  '/api/v2/admin/images/rename': { post: op('批量重命名（只改文件名，外链不变）') },
  // 支付回调
  '/api/pay/notify/wechat': { post: op('微信支付 V3 回调（验签 + APIv3 解密）', { security: [] }) },
  '/api/pay/notify/unionpay': { post: op('银联全渠道回调（RSA-SHA1 验签）', { security: [] }) },
  '/api/pay/capture/paypal': { post: op('PayPal 授权后服务端捕获订单') },
};

export function buildOpenApi(origin: string) {
  // 给所有操作补 tags
  const enriched: Record<string, Record<string, unknown>> = {};
  for (const [path, methods] of Object.entries(paths)) {
    enriched[path] = {};
    for (const [method, raw] of Object.entries(methods)) {
      const tag = path.includes('/admin/') ? '管理' : path.includes('/v1/') ? '兼容接口' : path.includes('/billing/') ? '商业化' : '开放接口';
      enriched[path][method] = { ...(raw as object), tags: [tag] };
    }
  }
  return {
    openapi: '3.0.3',
    info: {
      title: '云雀 Lark 开放接口',
      version: '2.0.0',
      description: '自建图床与云端相册的开放 API。鉴权使用 Authorization: Bearer <令牌>。',
    },
    servers: [{ url: origin }],
    tags: [{ name: '开放接口' }, { name: '管理' }, { name: '兼容接口' }, { name: '商业化' }],
    paths: enriched,
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', description: '在「设置 → API 令牌」创建' },
      },
    },
  };
}

export const apiPathCount = Object.values(paths).reduce((n, m) => n + Object.keys(m).length, 0);
