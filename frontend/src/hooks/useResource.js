import { useEffect, useState } from 'react'

export function useResource(load) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted()
      return load(controller.signal)
    }).then(data => {
      if (!controller.signal.aborted) setResult({ load, attempt, data, error: '' })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ load, attempt, data: null, error: error.message })
    })
    return () => controller.abort()
  }, [load, attempt])
  const current = result?.load === load && result.attempt === attempt
  return {
    loading: !current, data: current ? result.data : null, error: current ? result.error : '',
    retry: () => setAttempt(value => value + 1),
  }
}
