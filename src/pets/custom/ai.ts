import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../../platform';
import { parsePetProfile, type PetProfile } from './profile';

export interface VisionService {
  endpoint: string;
  model: string;
  apiKey?: string;
}

const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
const MAX_EDGE = 1024;
const MAX_RESPONSE_BYTES = 256 * 1024;
const TIMEOUT_MS = 120_000;

/** Turn a local raster into a small JPEG without retaining the filename or embedded metadata. */
export async function preparePetPhoto(file: File): Promise<string> {
  if (file.size > MAX_PHOTO_BYTES) throw new Error('照片大于 12 MB，请缩小后再选择。');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = String.fromCharCode(...header);
  const jpeg = signature.startsWith('\xff\xd8\xff');
  const png = signature.startsWith('\x89PNG\r\n\x1a\n');
  const webp = signature.startsWith('RIFF') && signature.slice(8) === 'WEBP';
  if (!jpeg && !png && !webp) throw new Error('请选择 JPG、PNG 或 WebP 格式的照片。');

  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
    } catch {
      throw new Error('读不到这张照片，请重新导出后再试。');
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法处理照片，请重新打开编辑器。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(source);
  }
}

/** Accept either an API base (including provider prefixes) or a full completion URL. */
export function resolveVisionEndpoint(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('请填写完整的服务地址，例如 https://api.openai.com/v1。');
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('远程服务请使用 HTTPS；本机服务可使用 http://localhost。');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('服务地址仅填写主机与路径，API Key 请填在独立栏位。');
  }
  const base = url.pathname.replace(/\/+$/, '') || '/v1';
  url.pathname = base.endsWith('/chat/completions') ? base : base + '/chat/completions';
  return url.href;
}

export const PET_PHOTO_PROMPT = [
  '请根据照片中宠物本身的外观，为「摸喵」生成一只卡通桌面猫。只输出一个 JSON 对象。',
  '格式示例：{"version":1,"name":"栗子","pattern":"tabby","furColor":"#c98042","markingColor":"#603e32","eyeColor":"#9cb26b"}。',
  'name 取 1 至 24 个字。pattern 选择最接近的花纹：solid 纯色、tabby 虎斑、bicolor 双色、point 重点色。',
  'furColor 为主体毛色，markingColor 为条纹、胸部与脚套或重点色的颜色，eyeColor 为虹膜色。三种颜色均使用 #RRGGBB 十六进制。',
  '请按照片调整示例中的名字、花纹和颜色。纯色可将 markingColor 设为 furColor。若画面没有宠物，请返回 {"error":"no_pet"}。',
].join('\n');

function httpError(status: number): Error {
  if (status === 401 || status === 403) return new Error(`服务拒绝了请求（${status}），请检查 API Key 和模型权限。`);
  if (status === 404) return new Error('服务未找到接口或模型（404），请核对服务地址和模型 ID。');
  if (status === 400 || status === 415 || status === 422) return new Error(`服务未接受图片（${status}），请确认模型支持视觉输入和 Chat Completions。`);
  if (status === 429) return new Error('服务达到用量或频率限制（429），请检查额度或稍后重试。');
  return new Error(`视觉服务返回 HTTP ${status}，请检查服务状态后重试。`);
}

async function browserCompletion(endpoint: string, apiKey: string, body: string): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(apiKey && { Authorization: 'Bearer ' + apiKey }) },
      body, signal: controller.signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    });
    if (!response.ok) throw httpError(response.status);
    const reader = response.body?.getReader();
    if (!reader) throw new Error('视觉服务返回了空响应。');
    const decoder = new TextDecoder();
    let text = '';
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('视觉服务返回的数据过大，请检查模型和接口地址。');
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    if (controller.signal.aborted) throw new Error('识别等待已超过两分钟，请确认模型已加载后重试。');
    if (error instanceof TypeError) throw new Error('无法连接视觉服务，请检查地址和网络；网页版还需要服务允许跨域请求（CORS）。');
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function readProfile(text: string): PetProfile {
  let value: unknown;
  try {
    const completion = JSON.parse(text);
    const content = completion?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error();
    const json = content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    value = JSON.parse(json);
  } catch {
    throw new Error('模型没有返回可用的 JSON 形象，请重试或更换视觉模型。');
  }
  if (value && typeof value === 'object' && 'error' in value && value.error === 'no_pet') {
    throw new Error('模型没有认出宠物，请选择一张宠物清晰可见的照片。');
  }
  try {
    return parsePetProfile(value);
  } catch {
    throw new Error('模型返回的花纹或颜色等形象字段无效，请重试或手动调整。');
  }
}

/** Called only by the user's generate action. The caller owns the in-memory credentials. */
export async function analyzePetPhoto(service: VisionService, photoDataUrl: string): Promise<PetProfile> {
  const endpoint = resolveVisionEndpoint(service.endpoint);
  const model = service.model.trim();
  const apiKey = service.apiKey?.trim() ?? '';
  if (!model || model.length > 256) throw new Error('请填写有效的视觉模型 ID。');
  if (apiKey.length > 8192 || /[^\x21-\x7e]/.test(apiKey)) throw new Error('API Key 含有空格或无效字符，请重新填写。');
  if (!photoDataUrl.startsWith('data:image/jpeg;base64,') || photoDataUrl.length > 2 * 1024 * 1024) {
    throw new Error('请重新选择一张照片。');
  }
  const body = JSON.stringify({
    model, stream: false,
    messages: [{ role: 'user', content: [
      { type: 'text', text: PET_PHOTO_PROMPT }, { type: 'image_url', image_url: { url: photoDataUrl } },
    ] }],
  });
  if (!isTauri()) return readProfile(await browserCompletion(endpoint, apiKey, body));

  // The native transport lets a user choose providers that don't expose browser CORS headers.
  const reply = await invoke<{ status: number; body: string }>('pet_vision_request', { endpoint, apiKey, body })
    .catch((error: unknown) => { throw new Error(typeof error === 'string' ? error : '无法连接视觉服务，请检查服务地址和网络。'); });
  if (reply.status < 200 || reply.status >= 300) throw httpError(reply.status);
  return readProfile(reply.body);
}
