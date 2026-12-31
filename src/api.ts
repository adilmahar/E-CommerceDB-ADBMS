import { useEffect, useState, useCallback } from 'react'
declare global { interface Window { api: { invoke: (name: string, args?: any) => Promise<{ ok: boolean; data?: any; error?: string }> } } }

// call a function in the Electron main process (where the DB code lives)
export async function call(name: string, args?: any) {
  const r = await window.api.invoke(name, args)
  if (!r.ok) throw new Error(r.error)
  return r.data
}

// small hook: load data when the page opens
export function useLoad(fn: () => Promise<any>, deps: any[] = [], every = 0) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    setLoading(true); setError('')
    fn().then(setData).catch((e) => setError(e.message)).finally(() => setLoading(false))
  }, deps)
  useEffect(reload, [reload])
  useEffect(() => { // silent refresh, no spinner
    if (!every) return
    let busy = false
    const id = setInterval(() => {
      if (busy || document.hidden) return // skip while the last request is running / window hidden
      busy = true
      fn().then((d) => { setData((prev: any) => (JSON.stringify(prev) === JSON.stringify(d) ? prev : d)); setError('') }).catch(() => {}).finally(() => { busy = false })
    }, every)
    return () => clearInterval(id)
  }, [reload, every])
  return { data, loading, error, reload }
}
