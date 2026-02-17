import { useSyncExternalStore } from "react";

export class TimeStore {
  private _time = 0;
  private _listeners = new Set<() => void>();

  getSnapshot = (): number => this._time;

  subscribe = (listener: () => void): (() => void) => {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  };

  setTime(ms: number): void {
    if (this._time === ms) return;
    this._time = ms;
    this._listeners.forEach((listener) => listener());
  }
}

export function useTimeStoreMs(store: TimeStore): number {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
