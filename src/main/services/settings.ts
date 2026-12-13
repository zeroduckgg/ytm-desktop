import { app } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { DownloadFormat, DownloadQuality, DownloadSettings } from '../../shared/types'
import { AppException } from './errors'
import { isValidTemplate } from './naming'

const FORMATS: readonly DownloadFormat[] = ['m4a', 'mp3', 'opus']
const QUALITIES: readonly DownloadQuality[] = [128, 192, 256, 320]

function defaults(): DownloadSettings {
  return {
    directory: join(app.getPath('music'), 'YTM Desktop'),
    format: 'm4a',
    quality: 256,
    template: '{artist} - {title}',
    concurrency: 3
  }
}

const settingsFile = (): string => join(app.getPath('userData'), 'settings.json')

/** Menggabungkan `patch` ke `base` sambil memvalidasi setiap field; field tidak valid -> INVALID_INPUT. */
function merge(base: DownloadSettings, patch: Record<string, unknown>): DownloadSettings {
  const next = { ...base }

  if (patch.directory !== undefined) {
    const d = patch.directory
    if (typeof d !== 'string' || !isAbsolute(d.trim()) || d.length > 500 || d.includes('\0')) {
      throw new AppException('INVALID_INPUT', 'Invalid directory')
    }
    next.directory = d.trim()
  }
  if (patch.format !== undefined) {
    if (!FORMATS.includes(patch.format as DownloadFormat)) throw new AppException('INVALID_INPUT', 'Invalid format')
    next.format = patch.format as DownloadFormat
  }
  if (patch.quality !== undefined) {
    if (!QUALITIES.includes(patch.quality as DownloadQuality)) throw new AppException('INVALID_INPUT', 'Invalid quality')
    next.quality = patch.quality as DownloadQuality
  }
  if (patch.template !== undefined) {
    if (!isValidTemplate(patch.template)) throw new AppException('INVALID_INPUT', 'Invalid template')
    next.template = patch.template.trim()
  }
  if (patch.concurrency !== undefined) {
    const c = patch.concurrency
    if (typeof c !== 'number' || !Number.isInteger(c) || c < 1 || c > 8) {
      throw new AppException('INVALID_INPUT', 'Invalid concurrency')
    }
    next.concurrency = c
  }
  return next
}

let current: DownloadSettings | null = null

export function getSettings(): DownloadSettings {
  if (!current) {
    let stored: Record<string, unknown> = {}
    try {
      stored = JSON.parse(readFileSync(settingsFile(), 'utf8')) as Record<string, unknown>
    } catch {
      /* belum ada / rusak -> pakai default */
    }
    try {
      current = merge(defaults(), stored)
    } catch {
      current = defaults()
    }
  }
  return current
}

export function updateSettings(patch: unknown): DownloadSettings {
  if (typeof patch !== 'object' || patch === null) throw new AppException('INVALID_INPUT', 'Invalid settings')
  const next = merge(getSettings(), patch as Record<string, unknown>)
  try {
    mkdirSync(next.directory, { recursive: true })
    writeFileSync(settingsFile(), JSON.stringify(next, null, 2), 'utf8')
  } catch (e) {
    throw new AppException('DISK_ERROR', `Cannot use folder: ${e instanceof Error ? e.message : String(e)}`)
  }
  current = next
  return next
}
