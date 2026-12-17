import "server-only";

export type ChangeQueue = <T>(change: () => Promise<T>) => Promise<T>;

export function createChangeQueue(): ChangeQueue {
  let lastChange: Promise<unknown> = Promise.resolve();
  return <T>(change: () => Promise<T>): Promise<T> => {
    const result = lastChange.then(change);
    lastChange = result.catch(() => undefined);
    return result;
  };
}
