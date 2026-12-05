import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { pages } from '@/lib/db/schema';
import { getSiteConfig } from '@/lib/settings';
import { getI18n } from '@/lib/i18n';
import { SiteFooter, SiteHeader } from '@/components/site/SiteHeader';

export const dynamic = 'force-dynamic';

function renderMarkdown(md: string) {
  // 极简白名单渲染：仅标题、粗体、行内代码、链接、段落，避免 XSS
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = md.split('\n');
  const out: string[] = [];
  let inCode = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.startsWith('```')) {
      out.push(inCode ? '</code></pre>' : '<pre class="md-code"><code>');
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(esc(line));
      continue;
    }
    if (!line.trim()) {
      out.push('<div class="md-gap"></div>');
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      out.push(`<h${level} class="md-h${level}">${esc(h[2])}</h${level}>`);
      continue;
    }
    let html = esc(line);
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code class="md-inline">$1</code>');
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    out.push(`<p class="md-p">${html}</p>`);
  }
  if (inCode) out.push('</code></pre>');
  return out.join('');
}

export default async function CustomPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [row] = await db.select().from(pages).where(eq(pages.slug, slug)).limit(1);
  if (!row || !row.enabled) notFound();
  const [site, i18n] = await Promise.all([getSiteConfig(), getI18n()]);

  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader
        siteName={site.siteName}
        signedIn={false}
        exploreEnabled={site.exploreEnabled}
        notice={site.notice}
        lang={i18n.lang}
      />
      <main className="mx-auto max-w-[760px] px-5 py-12">
        <h1 className="text-[28px] font-semibold tracking-tight">{row.title}</h1>
        <article
          className="prose-lark mt-8"
          dangerouslySetInnerHTML={{ __html: renderMarkdown(row.content) }}
        />
      </main>
      <SiteFooter siteName={site.siteName} lang={i18n.lang} icp={site.appearance.icp} links={site.appearance.footerLinks} />
    </div>
  );
}
