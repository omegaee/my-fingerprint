import { useCallback, useEffect, useRef, useState } from "react"
import type { DependencyList, Dispatch, SetStateAction } from "react"
import { debounce, sharedAsync } from "../timer"

export const useDebounceState = <S>(initialState: S | (() => S), wait?: number): [S, Dispatch<SetStateAction<S>>, (value: S) => void] => {
  const [state, setState] = useState(initialState)
  return [state, setState, useDebounceCallback(setState, wait)]
}

export const useDebounceCallback = function <T extends (...args: any) => any>(callback: T, wait?: number, deps?: DependencyList) {
  return useCallback(debounce(callback, wait), deps ?? [])
}

export const useAsyncApi = <A extends unknown[], R, E = unknown>(
  func: (...args: A) => Promise<R>,
  deps: React.DependencyList
) => {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<E>()

  const funcRef = useRef(func)
  funcRef.current = func

  const api = useCallback(sharedAsync(async (...args: A) => {
    setIsPending(true)
    return funcRef.current(...args)
      .catch(setError)
      .finally(() => setIsPending(false))
  }), deps);

  return { api, isPending, error }
}

export const useAsyncValue = <R, E = unknown>(
  func: () => Promise<R>,
  deps: React.DependencyList
) => {
  const [value, setValue] = useState<R>()
  const [isPending, setIsPending] = useState(true)
  const [error, setError] = useState<E>()

  const funcRef = useRef(func)
  funcRef.current = func

  const refresh = useCallback(sharedAsync(() => {
    setIsPending(true);
    return funcRef.current()
      .then(setValue)
      .catch(setError)
      .finally(() => setIsPending(false));
  }), deps)

  useEffect(() => {
    refresh();
  }, [refresh])

  return { value, setValue, isPending, error, refresh }
}

export const useAsyncEffect = (
  func: () => Promise<any>,
  deps: React.DependencyList
) => {
  const [isPending, setIsPending] = useState(true)

  const funcRef = useRef(func)
  funcRef.current = func

  const refresh = useCallback(sharedAsync(() => {
    setIsPending(true);
    return funcRef.current().finally(() => setIsPending(false));
  }), deps)

  useEffect(() => {
    refresh();
  }, [refresh])

  return { isPending, refresh }
}