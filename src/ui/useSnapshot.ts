import { useEffect, useState } from 'react'
import type { DealsSnapshot, SnapshotReader } from '../application/ports'

type State = { status: 'loading' } | { status: 'ready'; snapshot: DealsSnapshot } | { status: 'error'; message: string }

export function useSnapshot(reader: SnapshotReader): State {
  const [state, setState] = useState<State>({ status: 'loading' })
  useEffect(() => {
    let alive = true
    reader
      .read()
      .then((snapshot) => alive && setState({ status: 'ready', snapshot }))
      .catch((error: unknown) => alive && setState({ status: 'error', message: error instanceof Error ? error.message : String(error) }))
    return () => {
      alive = false
    }
  }, [reader])
  return state
}
