// Helpers for small inline compressed images, PDFs/files, and voice modulation playback

export const MAX_INLINE_FILE_BYTES = 300_000;
export const MAX_DATA_URL_LENGTH = 440_000;

export type VoiceEffect = 'natural' | 'studio' | 'warm' | 'bright' | 'robot';

export const VOICE_EFFECTS: Array<{ id: VoiceEffect; label: string; rate: number }> = [
  { id: 'natural', label: 'Natural', rate: 1.0 },
  { id: 'studio', label: 'Studio', rate: 0.98 },
  { id: 'warm', label: 'Warm', rate: 0.88 },
  { id: 'bright', label: 'Bright', rate: 1.15 },
  { id: 'robot', label: 'Synth', rate: 0.8 },
];

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 960,
  quality = 0.72
): Promise<{ dataUrl: string; sizeBytes: number; mimeType: string }> {
  const raw = await readFileAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = raw;
  });

  const scale = Math.min(1, maxWidth / Math.max(img.width, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let q = quality;
  let dataUrl = canvas.toDataURL('image/jpeg', q);
  while (dataUrl.length > MAX_DATA_URL_LENGTH && q > 0.35) {
    q -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', q);
  }
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Image is still too large after compression.');
  }
  const approxBytes = Math.round((dataUrl.length * 3) / 4);
  return { dataUrl, sizeBytes: approxBytes, mimeType: 'image/jpeg' };
}

export async function prepareSmallAttachment(
  file: File
): Promise<{ dataUrl: string; sizeBytes: number; mimeType: string; fileName: string; isImage: boolean }> {
  if (file.type.startsWith('image/')) {
    const compressed = await compressImageToDataUrl(file);
    return {
      ...compressed,
      fileName: file.name.slice(0, 120),
      isImage: true,
    };
  }
  if (file.size > MAX_INLINE_FILE_BYTES) {
    throw new Error('Keep documents/PDFs under 300 KB for inline Firestore sync.');
  }
  const dataUrl = await readFileAsDataUrl(file);
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Encoded file exceeds inline attachment cap (440 KB).');
  }
  return {
    dataUrl,
    sizeBytes: file.size,
    mimeType: file.type || 'application/octet-stream',
    fileName: file.name.slice(0, 120),
    isImage: false,
  };
}

export function playModulatedAudio(audioEl: HTMLAudioElement, effect: VoiceEffect): void {
  const preset = VOICE_EFFECTS.find((v) => v.id === effect) ?? VOICE_EFFECTS[0];
  audioEl.playbackRate = preset.rate;
  if ('preservesPitch' in audioEl) {
    (audioEl as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch =
      effect === 'natural' || effect === 'studio';
  }
  audioEl.currentTime = 0;
  audioEl.play().catch(() => {});
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
