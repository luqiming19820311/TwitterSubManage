import { useEffect, useRef, useState } from 'react';

interface NoteInputProps {
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  ariaLabel: string;
}

/**
 * Local-draft note input that prevents cross-tab or storage-echo caret jumps
 * while flushing changes smoothly (200ms debounce + immediate blur/unmount flush).
 */
export function NoteInput({ value, onCommit, placeholder, ariaLabel }: NoteInputProps) {
  const [draft, setDraft] = useState(value);
  const focusedRef = useRef(false);
  const dirtyRef = useRef(false);
  const latestDraftRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  onCommitRef.current = onCommit;

  useEffect(() => {
    if (!focusedRef.current && !dirtyRef.current && value !== draft) {
      setDraft(value);
      latestDraftRef.current = value;
    }
  }, [value, draft]);

  const flush = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (dirtyRef.current) {
      dirtyRef.current = false;
      onCommitRef.current(latestDraftRef.current);
    }
  };

  useEffect(() => () => flush(), []);

  return (
    <input
      type="text"
      className="tsm-input"
      maxLength={500}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={() => {
        focusedRef.current = false;
        const wasDirty = dirtyRef.current;
        flush();
        if (!wasDirty && value !== latestDraftRef.current) {
          setDraft(value);
          latestDraftRef.current = value;
        }
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        latestDraftRef.current = next;
        dirtyRef.current = true;
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(flush, 200);
      }}
    />
  );
}
