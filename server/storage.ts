import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

interface ObjectStorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

let cachedClient: S3Client | null = null;
let cachedEndpoint = '';
let cachedKeyId = '';

export function getObjectStorageConfig(): ObjectStorageConfig | null {
  const endpoint = (
    process.env.AWS_ENDPOINT_URL_S3 ||
    process.env.S3_ENDPOINT ||
    process.env.NEON_STORAGE_ENDPOINT ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const accessKeyId = (
    process.env.AWS_ACCESS_KEY_ID ||
    process.env.S3_ACCESS_KEY_ID ||
    process.env.NEON_STORAGE_ACCESS_KEY_ID ||
    ''
  ).trim();
  const secretAccessKey = (
    process.env.AWS_SECRET_ACCESS_KEY ||
    process.env.S3_SECRET_ACCESS_KEY ||
    process.env.NEON_STORAGE_SECRET_ACCESS_KEY ||
    ''
  ).trim();
  const region = (
    process.env.AWS_REGION ||
    process.env.S3_REGION ||
    process.env.NEON_STORAGE_REGION ||
    'us-east-1'
  ).trim();
  const bucket = (
    process.env.S3_BUCKET ||
    process.env.NEON_STORAGE_BUCKET ||
    'campus-attachments'
  ).trim();

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function isObjectStorageConfigured(): boolean {
  return getObjectStorageConfig() !== null;
}

function getS3Client(cfg: ObjectStorageConfig): S3Client {
  if (!cachedClient || cachedEndpoint !== cfg.endpoint || cachedKeyId !== cfg.accessKeyId) {
    cachedEndpoint = cfg.endpoint;
    cachedKeyId = cfg.accessKeyId;
    cachedClient = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return cachedClient;
}

function parseDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const match = /^data:([^;,]+)?(?:;charset=[^;,]+)?;base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = (match[1] || 'application/octet-stream').trim();
  try {
    const buffer = Buffer.from(match[2], 'base64');
    return { buffer, mimeType };
  } catch {
    return null;
  }
}

export async function uploadAttachmentToNeonStorage(opts: {
  chatId: string;
  attachmentId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
}): Promise<{ bucket: string; key: string; sizeBytes: number } | null> {
  const cfg = getObjectStorageConfig();
  if (!cfg) return null;
  const parsed = parseDataUrl(opts.dataUrl);
  if (!parsed) return null;

  const safeName = opts.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file';
  const key = `attachments/${opts.chatId}/${opts.attachmentId}_${safeName}`;
  const client = getS3Client(cfg);

  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: parsed.buffer,
      ContentType: (opts.mimeType || parsed.mimeType).slice(0, 100),
    })
  );

  return {
    bucket: cfg.bucket,
    key,
    sizeBytes: parsed.buffer.byteLength,
  };
}

export async function deleteAttachmentFromObjectStorage(bucket: string, key: string): Promise<void> {
  const cfg = getObjectStorageConfig();
  if (!cfg || !key || !key.startsWith('attachments/')) {
    throw new Error('Attachment object storage is not configured or the key is invalid.');
  }
  const client = getS3Client(cfg);
  await client.send(new DeleteObjectCommand({ Bucket: bucket || cfg.bucket, Key: key }));
}

export async function getAttachmentSignedReadUrl(
  bucket: string,
  key: string,
  expiresInSec = 300
): Promise<string | null> {
  const cfg = getObjectStorageConfig();
  if (!cfg) return null;
  const client = getS3Client(cfg);
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket || cfg.bucket,
      Key: key,
    }),
    { expiresIn: expiresInSec }
  );
}
