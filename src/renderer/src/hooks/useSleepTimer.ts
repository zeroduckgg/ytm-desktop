import { useEffect } from 'react'
import { usePlayback } from '../store/playback'
import { usePlayer } from '../store/player'
import { useToast } from '../store/toast'
import { tr } from '../store/lang'

/** Sleep timer: jeda pemutaran saat waktu habis. (Mode "akhir lagu" ditangani langsung oleh player.) */
export function useSleepTimer(): void {
  const mode = usePlayback((s) => s.sleepMode)
  useEffect(() => {
    if (mode !== 'timer') return
    const id = setInterval(() => {
      const { sleepMode, sleepEndsAt, clearSleep } = usePlayback.getState()
      if (sleepMode !== 'timer' || Date.now() < sleepEndsAt) return
      clearSleep()
      const p = usePlayer.getState()
      if (p.status === 'playing' || p.status === 'loading') p.togglePlay()
      useToast.getState().push(tr('sleep.done'))
    }, 1000)
    return () => clearInterval(id)
  }, [mode])
}
