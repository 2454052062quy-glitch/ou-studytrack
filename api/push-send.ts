import { timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendPushToUser, type WebPushPayload } from './_shared.js';

function isValidSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Webhook called by Google Apps Script to dispatch Web Push notifications
 * to all registered MacBook & iPhone PWA devices.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const expectedSecret = process.env.PUSH_WEBHOOK_SECRET;
  const authHeader = req.headers.authorization ?? '';
  const providedSecret = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';

  if (!expectedSecret || !providedSecret || !isValidSecret(providedSecret, expectedSecret)) {
    return res.status(401).json({ error: 'Unauthorized webhook secret' });
  }

  try {
    const body = (req.body ?? {}) as Partial<WebPushPayload> & { userId?: string };
    const userId = body.userId || process.env.SUPABASE_USER_ID;

    if (!userId) {
      return res.status(400).json({ error: 'Missing userId' });
    }

    const result = await sendPushToUser(userId, {
      title: body.title || 'OU StudyTrack — Cảnh báo Deadline',
      body: body.body || 'Bạn có deadline mới cần chú ý!',
      url: body.url || '/',
      tag: body.tag || `deadline-${Date.now()}`,
      requireInteraction: Boolean(body.requireInteraction),
    });

    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Push dispatch failed';
    return res.status(500).json({ ok: false, error: message });
  }
}
