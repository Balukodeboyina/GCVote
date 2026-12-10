import dotenv from 'dotenv';
dotenv.config();

const DEV_JWT_FALLBACK = 'pulsevote_dev_secret_key_12345';
const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = process.env.JWT_SECRET;

if (nodeEnv === 'production') {
  if (!rawJwtSecret || rawJwtSecret === DEV_JWT_FALLBACK || rawJwtSecret.length < 32) {
    throw new Error(
      'FATAL: JWT_SECRET must be set in production, must not use the dev fallback, and must be at least 32 characters.'
    );
  }
}

export const ENV = {
  PORT: parseInt(process.env.PORT || '4000', 10),
  NODE_ENV: nodeEnv,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  DATABASE_URL: process.env.DATABASE_URL || 'file:./dev.db',
  JWT_SECRET: rawJwtSecret || DEV_JWT_FALLBACK,
};

export function getAllowedOrigins(clientUrl = ENV.CLIENT_URL): string[] {
  const origins = [clientUrl];
  if (ENV.NODE_ENV !== 'production') {
    origins.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }
  return Array.from(new Set(origins.filter(Boolean)));
}
