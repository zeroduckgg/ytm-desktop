import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SessionState } from '../../shared/types'

const file = (): string => join(app.getPath('userData'), 'session.json')

export function saveSession(s: SessionState): void {
  try {
    writeFileSync(file(), JSON.stringify(s))
  } catch {
    /* bukan hal kritis */
  }
}

export function loadSession(): SessionState | null {
  try {
    const s = JSON.parse(readFileSync(file(), 'utf8')) as SessionState
    if (!Array.isArray(s.queue) || s.queue.length === 0) return null
    return s
  } catch {
    return null
  }
}
