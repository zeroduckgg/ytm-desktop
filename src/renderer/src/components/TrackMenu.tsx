import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, Disc3, Download, Radio, ListMusic, ListPlus, MoreHorizontal, Plus, SkipForward, Trash2, User } from 'lucide-react'
import type { Track } from '@shared/types'
import { useT } from '../store/lang'
import { useDownloads } from '../store/downloads'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'
import { usePlayer } from '../store/player'
import { useToast } from '../store/toast'

interface Props {
  track: Track
  /** Jika diisi, menu menampilkan "Hapus dari playlist ini". */
  onRemove?: () => void
}

const MENU_W = 248
const MENU_H = 300 // perkiraan tinggi untuk memutuskan membuka ke atas / ke bawah

function Item({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }): JSX.Element {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-white/10"
    >
      <span className="shrink-0 text-muted">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

export function TrackMenu({ track, onRemove }: Props): JSX.Element {
  const t = useT()
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  const [view, setView] = useState<'main' | 'playlists'>('main')
  const [newName, setNewName] = useState('')

  const playlists = useLibrary((s) => s.playlists)
  const open = pos !== null
  const close = (): void => {
    setPos(null)
    setView('main')
    setNewName('')
  }

  const toggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    if (open) return close()
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8))
    if (r.bottom + MENU_H + 8 > window.innerHeight) setPos({ left, bottom: window.innerHeight - r.top + 4 })
    else setPos({ left, top: r.bottom + 4 })
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (!menuRef.current?.contains(target) && !btnRef.current?.contains(target)) close()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const toast = (key: 'toast.addedQueue' | 'toast.playNext'): void => useToast.getState().push(t(key))
  const artistId = track.artists.find((a) => a.id)?.id
  const albumId = track.album?.id

  const addTo = async (id: number): Promise<void> => {
    const pl = playlists.find((p) => p.id === id)
    close()
    if (pl) await useLibrary.getState().addToPlaylist(pl, [track])
  }

  const createAndAdd = async (): Promise<void> => {
    const name = newName.trim()
    if (!name) return
    close()
    const created = await useLibrary.getState().createPlaylist(name)
    if (created) await useLibrary.getState().addToPlaylist(created, [track])
  }

  return (
    <>
      <button
        ref={btnRef}
        onClick={toggle}
        onDoubleClick={(e) => e.stopPropagation()}
        aria-label={t('menu.more')}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('menu.more')}
        className={`rounded-full p-1.5 text-muted hover:bg-white/10 hover:text-white ${open ? 'bg-white/10 text-white' : ''}`}
      >
        <MoreHorizontal size={18} />
      </button>

      {pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            // Event dari portal tetap "naik" ke komponen React induk (TrackRow) — hentikan di sini.
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: MENU_W }}
            className="z-50 max-h-80 animate-fadeIn overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-2xl"
          >
            {view === 'main' ? (
              <>
                <Item
                  icon={<SkipForward size={16} />}
                  label={t('menu.playNext')}
                  onClick={() => {
                    usePlayer.getState().playNext(track)
                    toast('toast.playNext')
                    close()
                  }}
                />
                <Item
                  icon={<ListPlus size={16} />}
                  label={t('menu.addQueue')}
                  onClick={() => {
                    usePlayer.getState().addToQueue(track)
                    toast('toast.addedQueue')
                    close()
                  }}
                />
                <Item
                  icon={<Radio size={16} />}
                  label={t('menu.radio')}
                  onClick={() => {
                    close()
                    void usePlayer.getState().startRadio(track)
                  }}
                />
                <Item icon={<ListMusic size={16} />} label={t('menu.addPlaylist')} onClick={() => setView('playlists')} />
                <Item
                  icon={<Download size={16} />}
                  label={t('menu.download')}
                  onClick={() => {
                    close()
                    void useDownloads.getState().enqueue([track])
                  }}
                />
                {artistId && (
                  <Item
                    icon={<User size={16} />}
                    label={t('menu.goArtist')}
                    onClick={() => {
                      useNav.getState().navigate({ name: 'artist', id: artistId })
                      close()
                    }}
                  />
                )}
                {albumId && (
                  <Item
                    icon={<Disc3 size={16} />}
                    label={t('menu.goAlbum')}
                    onClick={() => {
                      useNav.getState().navigate({ name: 'album', id: albumId })
                      close()
                    }}
                  />
                )}
                {onRemove && (
                  <Item
                    icon={<Trash2 size={16} />}
                    label={t('menu.removeFromPlaylist')}
                    onClick={() => {
                      close()
                      onRemove()
                    }}
                  />
                )}
              </>
            ) : (
              <>
                <button
                  onClick={() => setView('main')}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-muted hover:text-white"
                >
                  <ChevronLeft size={14} /> {t('menu.back')}
                </button>
                <form
                  className="flex items-center gap-2 px-3 pb-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void createAndAdd()
                  }}
                >
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    maxLength={80}
                    ref={(el) => el?.focus()}
                    placeholder={t('menu.playlistName')}
                    className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-2 py-1.5 text-sm outline-none focus:border-white/40"
                  />
                  <button
                    type="submit"
                    disabled={!newName.trim()}
                    title={t('menu.create')}
                    aria-label={t('menu.create')}
                    className="rounded-md bg-white p-1.5 text-black disabled:opacity-40"
                  >
                    <Plus size={16} />
                  </button>
                </form>
                <div className="my-1 border-t border-line" />
                {playlists.length === 0 && <div className="px-4 py-2 text-xs text-muted">{t('menu.noPlaylists')}</div>}
                {playlists.map((p) => (
                  <Item key={p.id} icon={<ListMusic size={16} />} label={p.name} onClick={() => void addTo(p.id)} />
                ))}
              </>
            )}
          </div>,
          document.body
        )}
    </>
  )
}
