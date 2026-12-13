import type { AppError, ErrorCode } from '../../shared/types'

export class AppException extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'AppException'
  }
}

const has = (text: string, needles: string[]): boolean => needles.some((n) => text.includes(n))

/** Memetakan error mentah (youtubei.js, fetch, yt-dlp stderr) ke kode error yang ramah untuk UI. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppException) return { code: err.code, message: err.message }

  const raw = err instanceof Error ? `${err.message} ${(err as { cause?: unknown }).cause ?? ''}` : String(err)
  const m = raw.toLowerCase()

  let code: AppError['code'] = 'UNKNOWN'
  if (has(m, ['enotfound', 'econnrefused', 'econnreset', 'etimedout', 'eai_again', 'getaddrinfo', 'fetch failed', 'network'])) {
    code = 'OFFLINE'
  } else if (has(m, ['not available in your country', 'blocked it in your country', 'geo restricted', 'geo-restricted', 'region'])) {
    code = 'REGION_BLOCKED'
  } else if (has(m, ['429', 'too many requests', 'rate limit', 'rate-limit'])) {
    code = 'RATE_LIMITED'
  } else if (has(m, ['sign in to confirm', 'login required', 'age-restricted', 'age restricted', 'members-only'])) {
    code = 'AUTH_REQUIRED'
  } else if (has(m, ['enospc', 'no space left', 'eacces', 'eperm', 'permission denied', 'ebusy'])) {
    code = 'DISK_ERROR'
  } else if (has(m, ['video unavailable', 'private video', 'has been removed', 'unavailable', 'no audio', 'could not find'])) {
    code = 'UNAVAILABLE'
  }
  return { code, message: raw.trim().slice(0, 500) }
}
