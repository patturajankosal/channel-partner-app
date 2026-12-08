import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../api/errors";
import { TimeoutError, withTimeout } from "../utils/timeout";
import { followWatch, type QueryState, type WatchLike } from "../utils/watch";

/** A stand-in for a Convex watch whose answer the test controls. */
function fakeWatch<T>() {
  let answer: () => T | undefined = () => undefined;
  let listener: (() => void) | null = null;
  const watch: WatchLike<T> = {
    onUpdate(callback) {
      listener = callback;
      return () => {
        listener = null;
      };
    },
    localQueryResult: () => answer(),
  };
  return {
    watch,
    deliver(next: () => T) {
      answer = next;
      listener?.();
    },
    subscribed: () => listener !== null,
  };
}

describe("followWatch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const follow = () => {
    const fake = fakeWatch<string>();
    const states: QueryState<string>[] = [];
    const stop = followWatch(fake.watch, (s) => states.push(s), 1000);
    return { fake, states, stop };
  };

  it("reports data and never times out afterwards", () => {
    const { fake, states } = follow();
    fake.deliver(() => "ready");
    vi.advanceTimersByTime(5000);
    expect(states).toEqual([{ data: "ready", problem: null }]);
  });

  it("turns a server error into state instead of throwing", () => {
    const { fake, states } = follow();
    expect(() =>
      fake.deliver(() => {
        throw new Error("Could not find public function for 'cpActivationOtp:getActivationStatus'");
      }),
    ).not.toThrow();
    vi.advanceTimersByTime(5000);
    expect(states).toEqual([{ data: undefined, problem: "server" }]);
  });

  it("reports silence as a timeout and still accepts a late answer", () => {
    const { fake, states } = follow();
    vi.advanceTimersByTime(1000);
    fake.deliver(() => "late");
    expect(states).toEqual([
      { data: undefined, problem: "timeout" },
      { data: "late", problem: null },
    ]);
  });

  it("stops cleanly", () => {
    const { fake, states, stop } = follow();
    stop();
    vi.advanceTimersByTime(5000);
    expect(fake.subscribed()).toBe(false);
    expect(states).toEqual([]);
  });
});

describe("withTimeout", () => {
  afterEach(() => vi.useRealTimers());

  it("passes through results and failures", async () => {
    await expect(withTimeout(Promise.resolve(1), 1000, "slow")).resolves.toBe(1);
    await expect(withTimeout(Promise.reject(new Error("no")), 1000, "slow")).rejects.toThrow("no");
  });

  it("stops waiting with its own message", async () => {
    vi.useFakeTimers();
    const waiting = withTimeout(new Promise(() => {}), 1000, "Took too long. It may still arrive.");
    const check = expect(waiting).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await check;
    expect(errorMessage(new TimeoutError("Took too long."))).toBe("Took too long.");
  });
});

describe("errorMessage for backend mismatches", () => {
  it("never shows a missing function name to the user", () => {
    const msg = errorMessage(
      new Error("[CONVEX Q(cpActivationOtp:getActivationStatus)] [Request ID: ab] Server Error\nCould not find public function for 'cpActivationOtp:getActivationStatus'."),
    );
    expect(msg).toMatch(/isn't available on the server/);
    expect(msg).not.toMatch(/cpActivationOtp/);
  });

  it("never shows a validator dump to the user", () => {
    const msg = errorMessage(
      new Error("[CONVEX M(cpActivationOtp:verify)] ArgumentValidationError: Object is missing the required field `requestId`."),
    );
    expect(msg).not.toMatch(/requestId|ArgumentValidationError/);
  });
});
