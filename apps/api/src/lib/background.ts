/**
 * Trabajo que sigue después de responder (leer metadatos, mandar avisos).
 * En un servidor normal basta con lanzarlo. En una función serverless el proceso se congela al
 * responder, así que el adaptador (apps/cloud) pasa aquí su `waitUntil` para que espere a que acabe.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

type WaitUntil = (promise: Promise<unknown>) => void;
const store = new AsyncLocalStorage<WaitUntil>();

/** Atiende una petición de modo que su trabajo en segundo plano se registre con `waitUntil`. */
export const withWaitUntil = <T>(waitUntil: WaitUntil, fn: () => T) => store.run(waitUntil, fn);

/** Lanza una tarea sin esperarla. Nunca rechaza: los errores van a `onError`. */
export function background(task: () => Promise<unknown>, onError: (err: unknown) => void) {
  const promise = Promise.resolve().then(task).catch(onError);
  store.getStore()?.(promise);
}
