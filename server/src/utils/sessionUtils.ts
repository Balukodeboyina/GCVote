import crypto from 'crypto';
import QRCode from 'qrcode';
import { ENV } from '../config/env.js';
import { SessionStatus } from '@pulsevote/shared';

// Unambiguous uppercase alphanumeric alphabet (excludes 0, O, 1, I, L)
const SESSION_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates an unpredictable session code using crypto.randomInt.
 */
export function generateSessionCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = crypto.randomInt(0, SESSION_CODE_ALPHABET.length);
    code += SESSION_CODE_ALPHABET[idx];
  }
  return code;
}

/**
 * Generates a high-entropy random participant identity token.
 */
export function generateParticipantToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hashes a participant token with SHA-256 for secure database storage.
 */
export function hashParticipantToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Valid status transitions for a LiveSession.
 */
const ALLOWED_TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  WAITING: ['ACTIVE', 'ENDED'],
  ACTIVE: ['PAUSED', 'ENDED'],
  PAUSED: ['ACTIVE', 'ENDED'],
  ENDED: [],
};

export function isValidStatusTransition(
  currentStatus: string,
  targetStatus: SessionStatus
): boolean {
  const allowed = ALLOWED_TRANSITIONS[currentStatus as SessionStatus];
  if (!allowed) return false;
  return allowed.includes(targetStatus);
}

/**
 * Builds the participant join URL for a given session code.
 */
export function buildJoinUrl(sessionCode: string): string {
  const baseUrl = ENV.CLIENT_URL.replace(/\/+$/, '');
  return `${baseUrl}/join/${encodeURIComponent(sessionCode)}`;
}

/**
 * Generates a base64 PNG data URL QR code for a join URL.
 */
export async function generateQrCodeDataUrl(joinUrl: string): Promise<string> {
  return QRCode.toDataURL(joinUrl, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
