'use client'
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div style={{ padding: 24, color: '#fff', background: '#111', minHeight: '100vh', fontFamily: 'monospace' }}>
      <h1>Erro no painel</h1>
      <pre style={{ whiteSpace: 'pre-wrap' }}>{error.message}{'\n\n'}{error.stack?.slice(0, 1500)}{'\n'}{error.digest}</pre>
      <button onClick={reset}>Tentar de novo</button>
    </div>
  )
}
