/**
 * Follows a live Convex query without letting it throw during render.
 *
 * `useQuery` rethrows a server error (a function that is not deployed, a rejected argument)
 * while React is rendering, which takes the whole screen down; and it stays `undefined` for
 * as long as the server is unreachable. Following the watch by hand turns both into state
 * the screen can show with a retry.
 */

export interface WatchLike<T> {
  onUpdate(callback: () => void): () => void;
  localQueryResult(): T | undefined;
}

/** "server" = the server answered with an error; "timeout" = no answer yet. */
export type QueryProblem = "server" | "timeout";

export interface QueryState<T> {
  data: T | undefined;
  problem: QueryProblem | null;
}

export const QUERY_TIMEOUT_MS = 12_000;

/** Reports every result of `watch` to `emit`. Returns the function that stops following. */
export function followWatch<T>(
  watch: WatchLike<T>,
  emit: (state: QueryState<T>) => void,
  timeoutMs = QUERY_TIMEOUT_MS,
): () => void {
  let answered = false;
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
    if (!answered) emit({ data: undefined, problem: "timeout" });
  }, timeoutMs);

  const settle = () => {
    answered = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const read = () => {
    try {
      const data = watch.localQueryResult();
      if (data === undefined) return;
      settle();
      emit({ data, problem: null });
    } catch (error) {
      settle();
      // console.log, not warn/error: the screen already tells the user, so no dev overlay.
      console.log("Query failed:", error instanceof Error ? error.message : String(error));
      emit({ data: undefined, problem: "server" });
    }
  };

  // A late answer still arrives here, so a timed-out screen recovers on its own.
  const unsubscribe = watch.onUpdate(read);
  read();

  return () => {
    settle();
    unsubscribe();
  };
}
