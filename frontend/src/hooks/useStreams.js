import { useEffect, useMemo, useState } from 'react'
import { onChange } from '../lib/storage.js'
import { fetchCreatedStreams, getCreatedStreams, listStreams } from '../services/streams.js'

const REFRESH_MS = 20_000

/**
 * Demo streams plus the ones teachers started from "Go live", refreshed every
 * 20 seconds so new streams show up without reloading the page.
 */
export function useStreams() {
  const [created, setCreated] = useState(getCreatedStreams)

  useEffect(() => {
    const load = () => fetchCreatedStreams().catch(() => {})
    const unsubscribe = onChange(() => setCreated(getCreatedStreams()))
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [])

  return useMemo(() => [...created, ...listStreams()], [created])
}
