import { useState, useEffect, useRef, useCallback } from "react";

export interface StreamingTextState {
  /** Partial texts currently being revealed, keyed by id */
  partials: Record<string, string>;
  /** Whether streaming is in progress */
  streaming: boolean;
  /** Set of ids that have finished streaming */
  done: Set<string>;
}

export function useStreamingText(
  charDelay = 5,
): {
  state: StreamingTextState;
  /** Provide entries to stream sequentially: each { id, text } is revealed char-by-char */
  start: (entries: { id: string; text: string }[]) => void;
  reset: () => void;
} {
  const [state, setState] = useState<StreamingTextState>({
    partials: {},
    streaming: false,
    done: new Set(),
  });

  const queueRef = useRef<{ id: string; text: string }[]>([]);
  const currentRef = useRef<{ id: string; text: string } | null>(null);
  const charIdxRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const doneRef = useRef<Set<string>>(new Set());

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const advance = useCallback(() => {
    // nothing in queue and nothing current → done
    if (queueRef.current.length === 0 && currentRef.current === null) {
      stopTimer();
      setState((prev) => ({ ...prev, streaming: false }));
      return;
    }

    // pick next entry from queue
    if (currentRef.current === null) {
      currentRef.current = queueRef.current.shift()!;
      charIdxRef.current = 0;
    }

    const { id, text } = currentRef.current;
    charIdxRef.current += 1;

    const finished = charIdxRef.current >= text.length;

    if (finished) {
      doneRef.current = new Set(doneRef.current);
      doneRef.current.add(id);
    }

    setState((prev) => ({
      ...prev,
      partials: {
        ...prev.partials,
        [id]: text.slice(0, charIdxRef.current),
      },
      done: new Set(doneRef.current),
    }));

    if (finished) {
      currentRef.current = null;
    }
  }, [stopTimer]);

  const start = useCallback(
    (entries: { id: string; text: string }[]) => {
      stopTimer();

      queueRef.current = entries.map((e) => ({ ...e }));
      currentRef.current = null;
      charIdxRef.current = 0;
      doneRef.current = new Set();

      const initialPartials: Record<string, string> = {};
      for (const e of entries) {
        initialPartials[e.id] = "";
      }

      setState({
        partials: initialPartials,
        streaming: true,
        done: new Set(),
      });

      timerRef.current = setInterval(advance, charDelay);
    },
    [charDelay, advance, stopTimer],
  );

  const reset = useCallback(() => {
    stopTimer();
    queueRef.current = [];
    currentRef.current = null;
    charIdxRef.current = 0;
    doneRef.current = new Set();
    setState({ partials: {}, streaming: false, done: new Set() });
  }, [stopTimer]);

  useEffect(() => {
    return () => stopTimer();
  }, [stopTimer]);

  return { state, start, reset };
}
