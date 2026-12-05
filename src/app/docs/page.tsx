import Link from 'next/link';
import { getSiteConfig } from '@/lib/settings';
import { Logo } from '@/components/Logo';
import { ApiTester } from '@/components/ApiTester';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'API 文档 · 云雀 Lark',
};

function Code({ children }: { children: string }) {
  return (
    <pre className="mt-2 overflow-x-auto rounded-xl border border-line bg-[#1a1a1f] px-4 py-3 text-[11.5px] leading-relaxed text-[#e6e4de]">
      <code>{children}</code>
    </pre>
  );
}

function Endpoint({
  method,
  path,
  desc,
  children,
}: {
  method: string;
  path: string;
  desc: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="border-t border-line-soft py-5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
            method === 'GET'
              ? 'bg-[#eaf3ff] text-[#2b62a8]'
              : method === 'DELETE'
                ? 'bg-[#fdeeee] text-[#a83b3b]'
                : 'bg-[#eaf6ef] text-[#2b7a54]'
          }`}
        >
          {method}
        </span>
        <code className="font-mono text-[12.5px] font-medium">{path}</code>
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{desc}</p>
      {children}
    </div>
  );
}

export default async function DocsPage() {
  const site = await getSiteConfig();

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-[#faf9f6]/85 backdrop-blur">
        <div className="mx-auto flex max-w-[900px] items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo className="h-7 w-7" />
            <span className="text-[13.5px] font-semibold tracking-tight">{site.siteName}</span>
          </Link>
          <Link href="/dashboard" className="text-[12px] text-ink-soft hover:text-ink">
            返回控制台
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[900px] px-5 py-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">API Reference</p>
        <h1 className="mt-2 text-[30px] font-semibold tracking-tight">接口文档</h1>
        <p className="mt-3 max-w-[640px] text-[13px] leading-relaxed text-muted">
          接口与兰空图床 v2 保持兼容：上传响应结构一致，PicGo、Typora、Obsidian 等客户端可直接接入。
          所有接口返回 JSON，业务失败时返回 HTTP 200 且 <code className="font-mono text-[12px]">status: error</code>，
          仅鉴权失败返回 401。
        </p>

        <ApiTester />

        <section className="card mt-8 p-6">
          <h2 className="text-[15px] font-semibold">认证</h2>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            在「设置 → API 令牌」创建令牌，请求时放在 Authorization 头。令牌只在创建时显示一次。
          </p>
          <Code>{`Authorization: Bearer 1|xxxxxxxxxxxxxxxxxxxxxxxx`}</Code>

          <h3 className="mt-6 text-[13px] font-medium">用邮箱密码换取令牌（兼容 v1）</h3>
          <Code>{`curl -X POST ${'{站点地址}'}/api/v1/tokens \\
  -H "Content-Type: application/json" \\
  -d '{"email":"you@example.com","password":"******"}'`}</Code>
        </section>

        <section className="card mt-4 p-6">
          <h2 className="text-[15px] font-semibold">图片</h2>

          <Endpoint
            method="POST"
            path="/api/v2/upload"
            desc="上传图片。multipart/form-data，字段 file 必填；可选 storage_id、album_id、is_public。相同文件会触发秒传。"
          >
            <Code>{`curl -X POST ${'{站点地址}'}/api/v2/upload \\
  -H "Authorization: Bearer $TOKEN" \\
  -F "file=@photo.jpg" \\
  -F "album_id=3" \\
  -F "is_public=1"`}</Code>
            <p className="mt-3 text-[11.5px] text-muted">响应中的 data 结构：</p>
            <Code>{`{
  "status": "success",
  "data": {
    "id": 128,
    "filename": "photo.jpg",
    "size": 284913,
    "width": 1600,
    "height": 1067,
    "public_url": "https://img.example.com/i/2026/12/04/ab12....jpg",
    "thumb_url": "...?p=thumb",
    "links": { "url": "...", "markdown": "![...](...)", "html": "...", "bbcode": "..." }
  }
}`}</Code>
          </Endpoint>

          <Endpoint method="GET" path="/api/v2/images" desc="分页列出当前用户的图片。参数：page、per_page、q（搜索文件名）、album_id、trash=1（回收站）。" />
          <Endpoint method="GET" path="/api/v2/images/{id}" desc="获取单张图片详情。" />
          <Endpoint method="PATCH" path="/api/v2/images/{id}" desc="修改图片。可传 filename、album_id、is_public。" />
          <Endpoint method="DELETE" path="/api/v2/images/{id}" desc="移入回收站（软删除）。" />
          <Endpoint
            method="DELETE"
            path="/api/v2/images"
            desc="批量操作。body: { ids: number[], restore?: boolean, force?: boolean }，分别对应恢复与彻底删除。"
          />
          <Endpoint method="POST" path="/api/v2/sign" desc="生成带过期时间的签名直链。body: { image_id, ttl }（ttl 秒，最大 30 天）。开启防盗链后，外部站点引用需要签名地址。" />

          <h3 className="mt-6 text-[13px] font-medium">图片处理参数</h3>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
            在原图地址后追加参数即可实时生成变体，结果落盘缓存并带 immutable 缓存头，CDN 可直接缓存。
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-line-soft text-[10.5px] text-muted">
                  <th className="py-2 pr-4 font-medium">参数</th>
                  <th className="py-2 pr-4 font-medium">说明</th>
                  <th className="py-2 font-medium">示例</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {[
                  ['w / h', '目标宽高（像素，16–4096）', '?w=800'],
                  ['fit', 'cover / contain / inside / fill', '?w=800&h=600&fit=cover'],
                  ['q', '质量 40–100，默认 82', '?q=90'],
                  ['f', '输出格式 webp / avif / jpeg / png', '?f=avif'],
                  ['p', '预设：thumb / sm / md / lg', '?p=thumb'],
                  ['blur', '高斯模糊 0.3–50', '?blur=8'],
                  ['sharpen', '锐化 0.5–10', '?sharpen=2'],
                  ['rotate', '旋转 90 / 180 / 270', '?rotate=90'],
                  ['gray', '去色，1 生效', '?gray=1'],
                  ['gravity', 'cover 裁剪重心，如 north / southeast', '?fit=cover&gravity=north'],
                ].map(([k, d, e]) => (
                  <tr key={k}>
                    <td className="py-2 pr-4 font-mono text-[11.5px]">{k}</td>
                    <td className="py-2 pr-4 text-muted">{d}</td>
                    <td className="py-2 font-mono text-[11px] text-ink-soft">{e}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card mt-4 p-6">
          <h2 className="text-[15px] font-semibold">相册与分享</h2>
          <Endpoint method="GET" path="/api/v2/albums" desc="列出相册及图片数量。" />
          <Endpoint method="POST" path="/api/v2/albums" desc="新建相册。body: { name, password? }" />
          <Endpoint method="PATCH" path="/api/v2/albums/{id}" desc="重命名或修改公开状态。" />
          <Endpoint method="DELETE" path="/api/v2/albums/{id}" desc="删除相册（图片回到未归类）。" />
          <Endpoint
            method="POST"
            path="/api/v2/shares"
            desc="创建分享。body: { image_id 或 album_id, password?, expires_in?（秒，0 为永久）, max_views? }。"
          >
            <Code>{`curl -X POST ${'{站点地址}'}/api/v2/shares \\
  -H "Authorization: Bearer $TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"image_id":128,"password":"1234","expires_in":604800}'`}</Code>
          </Endpoint>
          <Endpoint method="GET" path="/api/v2/shares" desc="列出我的分享链接及其访问次数、状态。" />
          <Endpoint method="PATCH" path="/api/v2/shares/{id}" desc="修改分享：enabled、password、expires_in、max_views、reset_views。" />
          <Endpoint method="DELETE" path="/api/v2/shares/{id}" desc="删除分享，链接立即失效。" />
        </section>

        <section className="card mt-4 p-6">
          <h2 className="text-[15px] font-semibold">客户端接入</h2>
          <ul className="mt-3 space-y-2 text-[12.5px] leading-relaxed text-muted">
            <li>
              <strong className="text-ink">PicGo</strong>：安装 <code className="font-mono">lankong</code> 插件，
              API 地址填站点根地址，令牌粘贴上面的 Bearer 值。
            </li>
            <li>
              <strong className="text-ink">Typora</strong>：图像 → 上传服务选 PicGo，或直接用自定义命令调
              <code className="ml-1 font-mono">/api/v2/upload</code>。
            </li>
            <li>
              <strong className="text-ink">Obsidian</strong>：使用 Image Auto Upload 插件，选择 PicGo 服务。
            </li>
          </ul>
        </section>

        <section className="card mt-4 p-6">
          <h2 className="text-[15px] font-semibold">错误码</h2>
          <div className="mt-3 space-y-2 text-[12px] text-muted">
            <p><code className="font-mono text-ink-soft">401</code> — 未认证或令牌无效，请检查 Authorization 头。</p>
            <p><code className="font-mono text-ink-soft">403</code> — 无权限：账号停用、非管理员访问后台、图片触发防盗链。</p>
            <p><code className="font-mono text-ink-soft">200 + status:error</code> — 业务校验失败，message 为可直接展示的中文原因。</p>
          </div>
        </section>

        <p className="mt-10 text-center text-[11px] text-muted">
          {site.siteName} · {site.siteDescription}
        </p>
      </main>
    </div>
  );
}
