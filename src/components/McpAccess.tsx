'use client'

import { useRef, useState } from 'react'
import { supabase } from '@/lib/supabase-client'

export default function McpAccess() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState('')
  const [scope, setScope] = useState('read')
  const [credential, setCredential] = useState<{ token: string; expiresAt: number }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function generate() {
    setBusy(true)
    setError('')
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) throw new Error('Volvé a iniciar sesión.')
      const res = await fetch('/api/mcp/token', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      if (dialog.current?.open) setCredential(body)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el token.')
    } finally {
      setBusy(false)
    }
  }

  async function copyToken() {
    if (!credential) return
    try {
      await navigator.clipboard.writeText(credential.token)
      setCopied(true)
    } catch {
      setError('Seleccioná el token y copialo manualmente.')
    }
  }

  return (
    <>
      <button className="header-logout" aria-haspopup="dialog" onClick={() => {
        setUrl(window.location.origin + '/api/mcp')
        dialog.current?.showModal()
      }}>MCP</button>
      <dialog ref={dialog} className="mcp-dialog" aria-labelledby="mcp-title" onClose={() => {
        setCredential(undefined)
        setScope('read')
        setCopied(false)
        setError('')
      }}>
        <section>
          <header>
            <h2 id="mcp-title">Conectar un asistente</h2>
            <button className="header-logout" onClick={() => dialog.current?.close()}>Cerrar</button>
          </header>
          <div className="field">
            <label htmlFor="mcp-url">URL de MCP · Streamable HTTP</label>
            <input id="mcp-url" readOnly value={url} onFocus={e => e.target.select()} />
          </div>
          <div className="field">
            <label htmlFor="mcp-scope">Permisos por 30 días</label>
            <select id="mcp-scope" value={scope} disabled={busy || !!credential} onChange={e => setScope(e.target.value)}>
              <option value="read">Solo consultar imágenes</option>
              <option value="share">Consultar y compartir imágenes</option>
            </select>
          </div>
          {scope === 'share' && <p>El asistente podrá dar acceso real a tus imágenes. Activá la aprobación manual de share_images en el cliente.</p>}
          {credential ? (
            <>
              <div className="field">
                <label htmlFor="mcp-token">Token Bearer · vence el {new Date(credential.expiresAt).toLocaleDateString('es-AR')}</label>
                <input id="mcp-token" type="password" autoComplete="off" readOnly value={credential.token} onFocus={e => e.target.select()} />
              </div>
              <p>Guardalo en la configuración privada del cliente. No lo pegues en el chat. Al cerrar se oculta y sigue válido hasta su vencimiento.</p>
              <button className="primary-action" onClick={copyToken}>{copied ? 'Token copiado' : 'Copiar token'}</button>
            </>
          ) : (
            <button className="primary-action" disabled={busy} onClick={generate}>{busy ? 'Generando…' : 'Generar token'}</button>
          )}
          {error && <div role="alert" className="form-alert">{error}</div>}
          <a href="/huawei-mcp.mjs" download>Descargar adaptador para clientes stdio</a>
        </section>
      </dialog>
    </>
  )
}
