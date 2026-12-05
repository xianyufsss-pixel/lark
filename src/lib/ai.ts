import { getAllSettings } from './settings';
import { decryptJSON } from './crypto';

/**
 * 统一 AI 驱动层：一套 OpenAI 兼容 Chat Completions 协议覆盖 19 家主流服务商，
 * Gemini 走 generateContent；同时提供文本、视觉、图片生成三种能力。
 * 全部 fetch 直调，零 SDK 依赖。
 *
 * 19 家逐家预设（开箱即用，用户只需选服务商 + 填密钥）：
 * OpenAI / 通义千问 / 豆包 / Kimi / DeepSeek / 智谱GLM / 百度千帆 / 腾讯混元 /
 * 讯飞星火 / 阶跃星辰 / MiniMax / 百川 / 零一万物 / Mistral / Groq / OpenRouter /
 * SiliconFlow / Ollama / Gemini（另 + 自定义端点）。
 */

export type AiProvider =
  | 'openai' | 'dashscope' | 'doubao' | 'kimi' | 'deepseek' | 'zhipu' | 'qianfan'
  | 'hunyuan' | 'spark' | 'stepfun' | 'minimax' | 'baichuan' | 'yi01' | 'mistral'
  | 'groq' | 'openrouter' | 'siliconflow' | 'ollama' | 'gemini' | 'custom';

export type AiPreset = {
  label: string;
  baseUrl: string;
  model: string;
  visionModel: string;
  imageModel: string;
  /** 该预设走的非标准协议：gemini=generateContent；其余默认 OpenAI 兼容 */
  protocol?: 'openai' | 'gemini';
  /** 站点若干无需 vision/image 能力的厂商，前端据此隐藏对应输入框 */
  capabilities?: { vision?: boolean; image?: boolean };
};

/** 19 家逐家预设 + 自定义端点。baseUrl 均为各家官方 OpenAI 兼容入口。 */
export const AI_PRESETS: Record<string, AiPreset> = {
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', visionModel: 'gpt-4o-mini', imageModel: 'gpt-image-1' },
  dashscope: { label: '通义千问（阿里云）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', visionModel: 'qwen-vl-max', imageModel: 'wanx2.1-t2i-turbo' },
  doubao: { label: '豆包 / 火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-1-6-flash', visionModel: 'doubao-seed-1-6-vision', imageModel: 'doubao-seedream-3-0-t2i' },
  kimi: { label: 'Kimi / 月之暗面', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', visionModel: 'moonshot-v1-8k-vision-preview', imageModel: '', capabilities: { image: false } },
  deepseek: { label: 'DeepSeek 深度求索', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', visionModel: '', imageModel: '', capabilities: { vision: false, image: false } },
  zhipu: { label: '智谱 GLM（BigModel）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', visionModel: 'glm-4v-flash', imageModel: 'cogview-3-flash' },
  qianfan: { label: '百度千帆（文心）', baseUrl: 'https://qianfan.baidubce.com/v2', model: 'ernie-speed-128k', visionModel: 'ernie-4.0-vl-turbo', imageModel: '', capabilities: { image: false } },
  hunyuan: { label: '腾讯混元', baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1', model: 'hunyuan-turbo', visionModel: 'hunyuan-vision', imageModel: '', capabilities: { image: false } },
  spark: { label: '讯飞星火', baseUrl: 'https://spark-api-open.xf-yun.com/v1', model: 'generalv3.5', visionModel: 'generalv3.5-vision', imageModel: '', capabilities: { image: false } },
  stepfun: { label: '阶跃星辰 Step', baseUrl: 'https://api.stepfun.com/v1', model: 'step-1-flash', visionModel: 'step-1v-8k', imageModel: '', capabilities: { image: false } },
  minimax: { label: 'MiniMax 稀宇', baseUrl: 'https://api.minimax.chat/v1', model: 'MiniMax-Text-01', visionModel: 'MiniMax-VL-01', imageModel: 'image-01', capabilities: { vision: true, image: true } },
  baichuan: { label: '百川智能', baseUrl: 'https://api.baichuan-ai.com/v1', model: 'Baichuan4', visionModel: '', imageModel: '', capabilities: { vision: false, image: false } },
  yi01: { label: '零一万物 01.AI', baseUrl: 'https://api.llm01.cn/v1', model: 'yi-lightning', visionModel: '', imageModel: '', capabilities: { vision: false, image: false } },
  mistral: { label: 'Mistral AI', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', visionModel: 'pixtral-12b-2409', imageModel: '', capabilities: { image: false } },
  groq: { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', visionModel: 'llama-3.2-90b-vision-preview', imageModel: '', capabilities: { image: false } },
  openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', visionModel: 'openai/gpt-4o-mini', imageModel: '', capabilities: { image: false } },
  siliconflow: { label: 'SiliconFlow 硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct', visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct', imageModel: 'black-forest-labs/FLUX.1-schnell' },
  ollama: { label: 'Ollama（本地部署）', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5', visionModel: 'qwen2.5vl', imageModel: '' },
  gemini: { label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash', visionModel: 'gemini-2.0-flash', imageModel: 'gemini-2.0-flash-preview-image-generation', protocol: 'gemini' },
  custom: { label: '自定义 OpenAI 兼容端点', baseUrl: '', model: '', visionModel: '', imageModel: '' },
};

/** 供前端下拉使用的精简预设列表 */
export function listAiPresets() {
  return Object.entries(AI_PRESETS).map(([key, p]) => ({
    key,
    label: p.label,
    model: p.model,
    visionModel: p.visionModel,
    imageModel: p.imageModel,
    capabilities: p.capabilities || { vision: true, image: true },
  }));
}

function secretOf(raw: string): string {
  if (!raw) return '';
  if (!raw.startsWith('v1.')) return raw;
  try {
    return decryptJSON<{ secret?: string }>(raw).secret ?? '';
  } catch {
    return raw;
  }
}

export type AiConfig = {
  provider: AiProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel: string;
  imageModel: string;
  /** 演示模式：无密钥时用内置结果，便于端到端验证 */
  demo: boolean;
};

export async function getAiConfig(overrides?: Partial<AiConfig>): Promise<AiConfig> {
  const map = await getAllSettings();
  const preset = AI_PRESETS[map.ai_provider] || AI_PRESETS.openai;
  const cfg: AiConfig = {
    provider: (map.ai_provider || 'openai') as AiProvider,
    baseUrl: map.ai_base_url || preset.baseUrl,
    apiKey: secretOf(map.ai_api_key || ''),
    model: map.ai_model || preset.model,
    visionModel: map.ai_vision_model || preset.visionModel,
    imageModel: map.ai_image_model || preset.imageModel,
    demo: map.ai_demo === '1' || !(map.ai_api_key || map.ai_base_url),
  };
  return { ...cfg, ...overrides };
}

export function aiConfigured(cfg: AiConfig): boolean {
  if (cfg.demo) return true;
  if (cfg.provider === 'ollama') return !!cfg.baseUrl;
  return !!cfg.apiKey;
}

/* ================= 文本生成 ================= */

export async function aiText(prompt: string, cfg: AiConfig): Promise<string> {
  if (cfg.demo) return demoText(prompt);
  if (cfg.provider === 'gemini') return geminiText(prompt, cfg);
  return openaiText(prompt, cfg);
}

async function openaiText(prompt: string, cfg: AiConfig, imageBase64?: string, mime = 'image/jpeg'): Promise<string> {
  const userContent = imageBase64
    ? [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: `data:${mime};base64,${imageBase64}` } },
      ]
    : prompt;
  const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: imageBase64 ? cfg.visionModel || cfg.model : cfg.model,
      messages: [{ role: 'user', content: userContent }],
      temperature: 0.3,
      max_tokens: 800,
    }),
  });
  if (!res.ok) throw new Error(`AI 请求失败（${res.status}）：${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return json.choices?.[0]?.message?.content || '';
}

async function geminiText(prompt: string, cfg: AiConfig, imageBase64?: string, mime = 'image/jpeg'): Promise<string> {
  const parts: Record<string, unknown>[] = [{ text: prompt }];
  if (imageBase64) parts.push({ inline_data: { mime_type: mime, data: imageBase64 } });
  const url = `${cfg.baseUrl.replace(/\/+$/, '')}/models/${cfg.visionModel || cfg.model}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.3, maxOutputTokens: 800 } }),
  });
  if (!res.ok) throw new Error(`Gemini 请求失败（${res.status}）：${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
}

/* ================= 视觉理解（标签 + 描述 + 审核） ================= */

export async function aiVision(prompt: string, image: Buffer, mime: string, cfg: AiConfig): Promise<string> {
  if (cfg.demo) return demoVision(prompt);
  const base64 = image.toString('base64');
  if (cfg.provider === 'gemini') return geminiText(prompt, cfg, base64, mime);
  return openaiText(prompt, cfg, base64, mime);
}

/** 从模型自由文本里稳健地抠出 JSON（兼容 ```json 包裹） */
export function parseJsonLoose<T = Record<string, unknown>>(text: string): T | null {
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch { /* fall through */ }
  const start = cleaned.search(/[{[]/);
  const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    } catch { /* fall through */ }
  }
  return null;
}

/* ================= 图片生成（润色） ================= */

export async function aiGenerateImage(prompt: string, cfg: AiConfig): Promise<Buffer> {
  if (cfg.demo) throw Object.assign(new Error('DEMO_IMAGE'), { demo: true });

  if (cfg.provider === 'gemini') {
    const url = `${cfg.baseUrl.replace(/\/+$/, '')}/models/${cfg.imageModel}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      }),
    });
    if (!res.ok) throw new Error(`Gemini 生图失败（${res.status}）：${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] };
    const data = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
    if (!data) throw new Error('Gemini 未返回图片数据');
    return Buffer.from(data, 'base64');
  }

  // OpenAI 兼容 images/generations
  const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/images/generations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.imageModel || undefined,
      prompt,
      n: 1,
      size: '1024x1024',
      response_format: 'b64_json',
    }),
  });
  if (!res.ok) {
    const txt = (await res.text()).slice(0, 200);
    // 部分兼容端点只返回 URL，不支持 b64_json，重试一次
    if (txt.includes('b64_json') || txt.includes('response_format')) {
      const retry = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/images/generations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({ model: cfg.imageModel || undefined, prompt, n: 1, size: '1024x1024' }),
      });
      if (retry.ok) {
        const rj = (await retry.json()) as { data?: { url?: string; b64_json?: string }[] };
        const item = rj.data?.[0];
        if (item?.b64_json) return Buffer.from(item.b64_json, 'base64');
        if (item?.url) {
          const img = await fetch(item.url);
          if (img.ok) return Buffer.from(await img.arrayBuffer());
        }
      }
    }
    throw new Error(`AI 生图失败（${res.status}）：${txt}`);
  }
  const json = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
  const item = json.data?.[0];
  if (item?.b64_json) return Buffer.from(item.b64_json, 'base64');
  if (item?.url) {
    const img = await fetch(item.url);
    if (img.ok) return Buffer.from(await img.arrayBuffer());
  }
  throw new Error('AI 未返回图片数据');
}

/* ================= demo 模式内置结果 ================= */

function demoText(prompt: string): string {
  if (/审核|违规|风险|score|moderation/i.test(prompt)) {
    return JSON.stringify({ score: 12, reason: '内容正常，未发现违规', label: 'pass' });
  }
  return '这是一段由演示 AI 生成的示例描述。';
}

function demoVision(prompt: string): string {
  if (/审核|违规|风险|score|moderation/i.test(prompt)) {
    return JSON.stringify({ score: 12, reason: '内容正常，未发现违规', label: 'pass' });
  }
  return JSON.stringify({
    tags: ['风景', '自然', '摄影', '旅行', '蓝色'],
    description: '一张在自然光下拍摄的风景照片，画面色彩柔和，主体清晰，适合用作博客配图或社交媒体分享。',
  });
}
