import { useToast } from '../store/toast'

export function Toaster(): JSX.Element {
  const toasts = useToast((s) => s.toasts)
  const dismiss = useToast((s) => s.dismiss)

  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          onClick={() => dismiss(toast.id)}
          className={`pointer-events-auto max-w-md animate-fadeIn rounded-full px-4 py-2 text-sm shadow-xl ${
            toast.kind === 'error' ? 'bg-red-600 text-white' : 'bg-white text-black'
          }`}
        >
          {toast.text}
        </button>
      ))}
    </div>
  )
}
