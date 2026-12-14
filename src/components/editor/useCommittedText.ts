"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Text field that keeps typing local and commits to the store after a pause (default 400 ms), on
 * blur, or when unmounted. One store update per pause means one live message and one undo step,
 * instead of one per keystroke. Changes from elsewhere (undo, a teammate) show up when you're not
 * mid-edit.
 *
 * Spread the result onto an <input>/<textarea>: `<Input {...useCommittedText(v, commit)} />`.
 */
export function useCommittedText(value: string, onCommit: (value: string) => void, delay = 400) {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const valueRef = useRef(value);
  const commitRef = useRef(onCommit);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  valueRef.current = value;
  commitRef.current = onCommit;

  const commit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (draftRef.current !== valueRef.current) commitRef.current(draftRef.current);
  }, []);

  // Follow outside changes unless an edit is pending.
  useEffect(() => {
    if (!timer.current) {
      draftRef.current = value;
      setDraft(value);
    }
  }, [value]);

  // Never lose the last keystrokes when the field goes away.
  useEffect(() => commit, [commit]);

  const onChange = useCallback(
    (e: { target: { value: string } }) => {
      draftRef.current = e.target.value;
      setDraft(e.target.value);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(commit, delay);
    },
    [commit, delay],
  );

  return { value: draft, onChange, onBlur: commit };
}
