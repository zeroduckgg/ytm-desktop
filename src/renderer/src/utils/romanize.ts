/**
 * Romanisasi ringan untuk lirik: Hangul (Revised Romanization, tanpa asimilasi bunyi), kana Jepang (Hepburn
 * sederhana) dan Sirilik. Kanji/Hanzi dan aksara lain dibiarkan apa adanya. Hasilnya perkiraan, bukan transkripsi resmi.
 */

const H_INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const H_MEDIAL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i']
const H_FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'p', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't']

const KANA: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゔ: 'vu'
}
const SMALL_Y: Record<string, string> = { ゃ: 'ya', ゅ: 'yu', ょ: 'yo' }

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g'
}

const katakanaToHiragana = (c: string): string => {
  const n = c.charCodeAt(0)
  return n >= 0x30a1 && n <= 0x30f6 ? String.fromCharCode(n - 0x60) : c
}

function romanizeKana(chars: string[], i: number): { out: string; used: number } | null {
  const c = katakanaToHiragana(chars[i])
  if (c === 'っ') {
    const next = romanizeKana(chars, i + 1)
    if (!next || !next.out) return { out: '', used: 1 }
    const first = next.out.startsWith('ch') ? 't' : next.out[0]
    return { out: first + next.out, used: 1 + next.used }
  }
  if (c === 'ー') return { out: '', used: 1 }
  const base = KANA[c]
  if (base === undefined) return null
  const small = SMALL_Y[katakanaToHiragana(chars[i + 1] ?? '')]
  if (small && base.endsWith('i') && base.length >= 2) {
    // きゃ → kya, しゃ → sha, ちゃ → cha, じゃ → ja
    const stem = base.slice(0, -1)
    const y = small.slice(1) // a / u / o
    const out = stem === 'sh' || stem === 'ch' || stem === 'j' ? stem + y : stem + small
    return { out, used: 2 }
  }
  return { out: base, used: 1 }
}

export function romanizeLine(text: string): string {
  const chars = Array.from(text)
  let out = ''
  for (let i = 0; i < chars.length; ) {
    const ch = chars[i]
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00
      out += H_INITIAL[Math.floor(s / 588)] + H_MEDIAL[Math.floor((s % 588) / 28)] + H_FINAL[s % 28]
      i++
      continue
    }
    if ((code >= 0x3041 && code <= 0x3096) || (code >= 0x30a1 && code <= 0x30fa) || ch === 'ー') {
      const r = romanizeKana(chars, i)
      if (r) {
        out += r.out
        i += r.used
        continue
      }
    }
    const lower = ch.toLowerCase()
    if (lower in CYR) {
      const r = CYR[lower]
      out += ch !== lower && r ? r[0].toUpperCase() + r.slice(1) : r
      i++
      continue
    }
    out += ch
    i++
  }
  return out
}

/** Romanisasi satu baris bila mengandung aksara yang didukung; null bila tidak ada yang berubah. */
export function romanize(text: string): string | null {
  if (!/[ぁ-ヿ가-힣Ѐ-ӿ]/.test(text)) return null
  const r = romanizeLine(text).trim()
  return r && r !== text ? r : null
}
