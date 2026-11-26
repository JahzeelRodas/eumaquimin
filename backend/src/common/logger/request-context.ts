import { AsyncLocalStorage } from 'node:async_hooks';

interface RequestStore {
  traceId: string;
}

const storage = new AsyncLocalStorage<RequestStore>();

export function runWithTraceId<T>(traceId: string, callback: () => T): T {
  return storage.run({ traceId }, callback);
}

export function getTraceId(): string | undefined {
  return storage.getStore()?.traceId;
}
