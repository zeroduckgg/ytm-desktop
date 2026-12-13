import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useT } from '../store/lang'
import { useSearch } from '../store/search'

export function SearchBar(): JSX.Element {
  const t = useT()
  const query = useSearch((s) => s.query)
  const suggestions = useSearch((s) => s.suggestions)
  const setQuery = useSearch((s) => s.setQuery)
  const loadSuggestions = useSearch((s) => s.loadSuggestions)
  const clearSuggestions = useSearch((s) => s.clearSuggestions)
  const submit = useSearch((s) => s.submit)

  const [focused, setFocused] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const debounce = useRef<ReturnType<typeof setTimeout>>()
  const typing = useRef(false) // saran hanya diambil saat user mengetik, bukan saat query di-set program

  useEffect(() => {
    if (!typing.current) return
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => void loadSuggestions(query), 200)
    return () => clearTimeout(debounce.current)
  }, [query, loadSuggestions])

  // Ctrl+K / Ctrl+L memfokuskan kolom cari
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && (e.key === 'k' || e.key === 'l')) {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const open = focused && suggestions.length > 0

  const choose = (text: string): void => {
    typing.current = false
    setHighlight(-1)
    void submit(text)
    inputRef.current?.blur()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown' && open) {
      e.preventDefault()
      setHighlight((h) => (h + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp' && open) {
      e.preventDefault()
      setHighlight((h) => (h <= 0 ? suggestions.length - 1 : h - 1))
    } else if (e.key === 'Enter') {
      choose(open && highlight >= 0 ? suggestions[highlight] : query)
    } else if (e.key === 'Escape') {
      clearSuggestions()
      inputRef.current?.blur()
    }
  }

  return (
    <div className="relative w-full max-w-2xl">
      <div
        className={`flex items-center gap-2 rounded-full border px-4 py-2.5 transition-colors ${
          focused ? 'border-white/30 bg-white/15' : 'border-transparent bg-white/10'
        }`}
      >
        <Search size={18} className="shrink-0 text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            typing.current = true
            setHighlight(-1)
            setQuery(e.target.value)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 120)}
          onKeyDown={onKeyDown}
          placeholder={t('search.placeholder')}
          spellCheck={false}
          autoComplete="off"
          aria-label={t('nav.search')}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
        {query && (
          <button
            aria-label={t('common.dismiss')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              typing.current = false
              setQuery('')
              clearSuggestions()
              inputRef.current?.focus()
            }}
            className="text-muted hover:text-white"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-2 animate-fadeIn overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-2xl"
        >
          {suggestions.map((s, i) => (
            <li
              key={s}
              role="option"
              aria-selected={i === highlight}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
              onMouseEnter={() => setHighlight(i)}
              className={`flex cursor-pointer items-center gap-3 px-4 py-2 text-sm ${
                i === highlight ? 'bg-white/10' : ''
              }`}
            >
              <Search size={14} className="shrink-0 text-muted" />
              <span className="truncate">{s}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
