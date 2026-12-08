import { toBlob, toJpeg } from 'html-to-image';

// ============================================================
// 명세서를 이미지(PNG·JPG)로 만들기 — 위챗·카카오톡으로 학부모에게 보낼 때 사용
// (링크 대신 이미지를 보내면 학부모가 다른 학생 정보가 있는 화면에 들어올 수 없음)
// ============================================================

const dataUrlCache = new Map<string, Promise<string>>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function fetchAsDataUrl(url: string): Promise<string> {
  let p = dataUrlCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`font ${res.status}`);
        return res.blob();
      })
      .then(blobToDataUrl);
    p.catch(() => dataUrlCache.delete(url));
    dataUrlCache.set(url, p);
  }
  return p;
}

/** 'U+ac00-ac4f,U+0041,U+4??' → [[from, to], ...] */
export function parseUnicodeRange(text: string): [number, number][] {
  return text
    .split(',')
    .map((part) => part.trim().replace(/^u\+/i, ''))
    .filter(Boolean)
    .map((part) => {
      if (part.includes('?')) return [parseInt(part.replace(/\?/g, '0'), 16), parseInt(part.replace(/\?/g, 'f'), 16)];
      const [a, b] = part.split('-');
      const from = parseInt(a, 16);
      return [from, b ? parseInt(b, 16) : from];
    });
}

/**
 * 글꼴(Pretendard)은 글자 묶음별로 나뉘어 있어서 전부 넣으면 무겁습니다.
 * 명세서에 실제로 쓰인 글자가 들어 있는 묶음만 골라 이미지 안에 넣습니다.
 */
export function pickFontFaces(css: string, text: string): { block: string; url: string }[] {
  const codes = new Set<number>();
  for (const ch of text) codes.add(ch.codePointAt(0)!);
  const out: { block: string; url: string }[] = [];
  for (const block of css.match(/@font-face\s*\{[^}]*\}/g) || []) {
    const url = block.match(/url\((['"]?)([^'")]+)\1\)/)?.[2];
    if (!url) continue;
    const range = block.match(/unicode-range\s*:\s*([^;}]+)/)?.[1];
    if (range) {
      const ranges = parseUnicodeRange(range);
      let hit = false;
      for (const c of codes) {
        if (ranges.some(([a, b]) => c >= a && c <= b)) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
    }
    out.push({ block, url });
  }
  return out;
}

let cssTextPromise: Promise<{ css: string; base: string } | null> | null = null;

function fontStylesheet(): Promise<{ css: string; base: string } | null> {
  if (!cssTextPromise) {
    const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="pretendard"]');
    cssTextPromise = link
      ? fetch(link.href)
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`css ${r.status}`))))
          .then((css) => ({ css, base: link.href }))
      : Promise.resolve(null);
    cssTextPromise.catch(() => {
      cssTextPromise = null;
    });
  }
  return cssTextPromise;
}

async function fontEmbedCSSFor(text: string): Promise<string | null> {
  const sheet = await fontStylesheet();
  if (!sheet) return null;
  const faces = pickFontFaces(sheet.css, text);
  const blocks = await Promise.all(
    faces.map(async ({ block, url }) => {
      const data = await fetchAsDataUrl(new URL(url, sheet.base).href);
      return block.replace(/src\s*:[^;}]+/, `src:url(${data}) format('woff2')`);
    }),
  );
  return blocks.join('\n') || null;
}

const isWebKit =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent)));

async function imageOptions(node: HTMLElement) {
  let fontEmbedCSS: string | null = null;
  try {
    fontEmbedCSS = await fontEmbedCSSFor(node.textContent || '');
  } catch {
    /* 기기 글꼴 사용 */
  }
  return {
    pixelRatio: Math.min(3, Math.max(2, window.devicePixelRatio || 1)),
    backgroundColor: '#ffffff',
    style: { margin: '0', borderRadius: '0', boxShadow: 'none' },
    ...(fontEmbedCSS ? { fontEmbedCSS } : { skipFonts: true }),
  };
}

/** 요소를 PNG로. 글꼴을 못 불러오면 기기 기본 글꼴로 만듭니다. */
export async function elementToPng(node: HTMLElement): Promise<Blob> {
  const options = await imageOptions(node);
  // 사파리는 첫 번째 그리기에서 글꼴이 빠지는 경우가 있어 한 번 더 그립니다
  if (isWebKit) await toBlob(node, options).catch(() => null);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error('이미지를 만들지 못했습니다');
  return blob;
}

export async function elementToJpeg(node: HTMLElement): Promise<Blob> {
  const options = { ...(await imageOptions(node)), quality: 0.95 };
  if (isWebKit) await toJpeg(node, options).catch(() => null);
  const dataUrl = await toJpeg(node, options);
  const response = await fetch(dataUrl);
  return response.blob();
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 휴대폰: 공유 시트(카카오톡 등)로 바로 보내기
 * PC 등 공유가 안 되는 곳: 파일로 저장
 * 반환값: 'shared' | 'downloaded' | 'cancelled'
 */
export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type || 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // 사용자 동작이 만료된 경우 등 → 파일 저장으로
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}
