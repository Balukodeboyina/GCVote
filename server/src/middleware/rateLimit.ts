import { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
}

const stores = new Set<Map<string, RateLimitEntry>>();

/**
 * Clears all in-memory rate limit buckets (useful for test isolation).
 */
export function clearAllRateLimits(): void {
  for (const store of stores) {
    store.clear();
  }
}

/**
 * Lightweight sliding/fixed-window in-memory rate limiter middleware.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const store = new Map<string, RateLimitEntry>();
  stores.add(store);

  const message =
    options.message || 'Too many requests. Please wait a moment and try again.';

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    // Prevent unbounded memory growth from expired IP buckets
    if (store.size > 1000) {
      for (const [k, v] of store.entries()) {
        if (now > v.resetAt) {
          store.delete(k);
        }
      }
    }

    const entry = store.get(key);

    if (!entry || now > entry.resetAt) {
      store.set(key, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      next();
      return;
    }

    if (entry.count >= options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: message,
        retryAfterSeconds,
      });
      return;
    }

    entry.count += 1;
    next();
  };
}
