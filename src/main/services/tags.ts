import { writeFile } from 'node:fs/promises'
import type { DownloadFormat } from '../../shared/types'
import { appFetch } from './netProxy'

/* ------------------------------------------------------------------ */
/* Metadata (file ffmetadata)                                          */
/* ------------------------------------------------------------------ */

/** Escape nilai untuk format ffmetadata: karakter  =  ;  #  \  dan baris baru harus diawali backslash. */
export function ffmetaEscape(value: string): string {
  return value.replace(/[\\=;#]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\\n')
}

/**
 * Isi file ffmetadata. Tag ditulis lewat file (bukan argumen baris perintah) supaya aman dari masalah
 * escaping dan batas panjang argumen Windows (cover untuk opus bisa ratusan KB).
 */
export function buildMetadataFile(tags: Record<string, string | undefined>): string {
  const lines = [';FFMETADATA1']
  for (const [key, value] of Object.entries(tags)) {
    if (value) lines.push(`${key}=${ffmetaEscape(value)}`)
  }
  return `${lines.join('\n')}\n`
}

/* ------------------------------------------------------------------ */
/* Cover art untuk Ogg Opus: METADATA_BLOCK_PICTURE (blok PICTURE FLAC)*/
/* ------------------------------------------------------------------ */

/** Membaca ukuran gambar dari header JPEG (marker SOFn). Mengembalikan 0x0 bila tidak ditemukan. */
export function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++
      continue
    }
    const marker = buf[i + 1]
    if (marker === 0xff) {
      i++
      continue
    }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    }
    i += 2 + buf.readUInt16BE(i + 2)
  }
  return { width: 0, height: 0 }
}

/** Membangun blok PICTURE (format FLAC) untuk cover depan JPEG. */
export function flacPictureBlock(jpeg: Buffer): Buffer {
  const mime = Buffer.from('image/jpeg', 'ascii')
  const { width, height } = jpegSize(jpeg)
  const head = Buffer.alloc(8 + mime.length + 24)
  let o = 0
  head.writeUInt32BE(3, o) // tipe 3 = cover (depan)
  o += 4
  head.writeUInt32BE(mime.length, o)
  o += 4
  mime.copy(head, o)
  o += mime.length
  head.writeUInt32BE(0, o) // panjang deskripsi
  o += 4
  head.writeUInt32BE(width, o)
  o += 4
  head.writeUInt32BE(height, o)
  o += 4
  head.writeUInt32BE(24, o) // color depth
  o += 4
  head.writeUInt32BE(0, o) // jumlah warna terindeks
  o += 4
  head.writeUInt32BE(jpeg.length, o)
  return Buffer.concat([head, jpeg])
}

/* ------------------------------------------------------------------ */
/* Argumen ffmpeg                                                      */
/* ------------------------------------------------------------------ */

export interface EncodeOptions {
  input: string
  output: string
  format: DownloadFormat
  quality: number // kbps
  metadataFile: string
  /** Path cover JPEG untuk di-embed sebagai gambar terlampir (m4a/mp3). Untuk opus cover lewat metadata file. */
  coverFile?: string
}

/** Argumen ffmpeg untuk konversi + tag + cover. Dipanggil dengan spawn (tanpa shell), jadi tidak ada escaping shell. */
export function buildEncodeArgs(o: EncodeOptions): string[] {
  const withPicture = Boolean(o.coverFile) && o.format !== 'opus'
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', o.input]
  let metaIndex = 1
  if (withPicture && o.coverFile) {
    args.push('-i', o.coverFile)
    metaIndex = 2
  }
  args.push('-f', 'ffmetadata', '-i', o.metadataFile)
  args.push('-map', '0:a:0')
  if (withPicture) args.push('-map', '1:v:0')
  args.push('-map_metadata', String(metaIndex), '-map_chapters', '-1')

  const bitrate = `${o.quality}k`
  switch (o.format) {
    case 'm4a':
      args.push('-c:a', 'aac', '-b:a', bitrate)
      if (withPicture) args.push('-c:v', 'copy', '-disposition:v:0', 'attached_pic')
      args.push('-movflags', '+faststart')
      break
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', bitrate, '-id3v2_version', '3')
      if (withPicture) {
        args.push('-c:v', 'copy', '-disposition:v:0', 'attached_pic')
        args.push('-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)')
      }
      break
    case 'opus':
      args.push('-c:a', 'libopus', '-b:a', bitrate, '-vbr', 'on', '-application', 'audio')
      break
  }
  args.push(o.output)
  return args
}

/* ------------------------------------------------------------------ */
/* Pengambilan cover                                                   */
/* ------------------------------------------------------------------ */

const COVER_HOST = /(^|\.)(googleusercontent|ggpht|ytimg|youtube)\.com$/i

/** Minta versi resolusi tinggi dari URL thumbnail googleusercontent. */
export function hiResThumbnail(url: string): string {
  return url.replace(/=w\d+-h\d+[^&]*$/, '=w1200-h1200-l90-rj').replace(/=s\d+[^&]*$/, '=s1200')
}

/** Mengunduh cover ke `dest`. Hanya host YouTube/Google yang diizinkan; ukuran dibatasi 10 MB. */
export async function fetchCover(url: string, dest: string): Promise<void> {
  const u = new URL(url)
  if (u.protocol !== 'https:' || !COVER_HOST.test(u.hostname)) throw new Error('Cover host not allowed')
  const res = await appFetch(hiResThumbnail(url), { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Cover HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length === 0 || buf.length > 10 * 1024 * 1024) throw new Error('Cover size invalid')
  await writeFile(dest, buf)
}
