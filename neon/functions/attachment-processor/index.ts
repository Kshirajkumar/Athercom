import { Pool } from 'pg';

interface StorageCreatedEvent {
  bucket?: string;
  key?: string;
  size?: number;
  contentType?: string;
}

export default async function handleAttachmentUploaded(req: Request): Promise<Response> {
  if (req.method === 'GET') {
    return Response.json({ ok: true, function: 'attachment-processor' });
  }

  let payload: StorageCreatedEvent = {};
  try {
    payload = (await req.json()) as StorageCreatedEvent;
  } catch {
    return Response.json({ error: 'Invalid event payload' }, { status: 400 });
  }

  const key = typeof payload.key === 'string' ? payload.key.trim() : '';
  const bucket = typeof payload.bucket === 'string' ? payload.bucket.trim() : 'campus-attachments';
  if (!key) {
    return Response.json({ ok: true, skipped: 'No storage key provided' });
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) {
    return Response.json({ ok: true, bucket, key, processed: false, reason: 'DATABASE_URL unset' });
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
    max: 1,
  });

  try {
    const result = await pool.query(
      `UPDATE attachments
       SET processed = true
       WHERE storage_key = $1 AND ($2 = '' OR storage_bucket = $2)
       RETURNING id`,
      [key, bucket]
    );
    return Response.json({
      ok: true,
      bucket,
      key,
      processed: true,
      updatedRows: result.rowCount ?? 0,
    });
  } catch (err) {
    console.error('attachment-processor error:', err);
    return Response.json({ error: 'Processing failed' }, { status: 500 });
  } finally {
    await pool.end().catch(() => {});
  }
}
