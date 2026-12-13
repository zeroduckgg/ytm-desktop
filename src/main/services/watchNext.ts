import type { Track } from '../../shared/types'

/**
 * Mem-parsing respons endpoint `/next` (YouTube Music) menjadi daftar lagu.
 * Dipakai untuk playlist "Mix"/radio (list=RD...) yang tidak bisa dibuka lewat browse playlist biasa.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const text = (runs: Json): string =>
  Array.isArray(runs?.runs) ? runs.runs.map((r: Json) => r?.text ?? '').join('') : typeof runs?.simpleText === 'string' ? runs.simpleText : ''

function duration(s: string): number | undefined {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(s.trim())
  if (!m) return undefined
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

function panelContents(data: Json): Json[] {
  const tabs = data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs
  const panel = tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer
  return Array.isArray(panel?.contents) ? panel.contents : []
}

export function parseWatchNext(data: Json): Track[] {
  const out: Track[] = []
  const seen = new Set<string>()
  for (const entry of panelContents(data)) {
    const r: Json = entry?.playlistPanelVideoRenderer ?? entry?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer
    const id = r?.videoId
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(id) || seen.has(id)) continue
    seen.add(id)

    const artists: Track['artists'] = []
    let album: Track['album']
    for (const run of r?.longBylineText?.runs ?? []) {
      const be = run?.navigationEndpoint?.browseEndpoint
      const type = be?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType
      if (!be?.browseId || typeof run?.text !== 'string') continue
      if (type === 'MUSIC_PAGE_TYPE_ALBUM') album = { id: be.browseId, name: run.text }
      else if (type === 'MUSIC_PAGE_TYPE_ARTIST' || type === 'MUSIC_PAGE_TYPE_USER_CHANNEL') artists.push({ id: be.browseId, name: run.text })
    }
    if (artists.length === 0) {
      // tanpa tautan artis: ambil teks pertama sebelum pemisah "•"
      const first = text(r?.longBylineText).split('•')[0]?.trim()
      if (first) artists.push({ name: first })
    }

    const thumbs: Json[] = r?.thumbnail?.thumbnails ?? []
    const thumb = thumbs[thumbs.length - 1]?.url
    out.push({
      kind: 'track',
      id,
      title: text(r?.title).slice(0, 300),
      artists,
      album,
      durationSec: duration(text(r?.lengthText)),
      thumbnail: typeof thumb === 'string' && thumb.startsWith('https://') ? thumb : undefined
    })
  }
  return out
}
