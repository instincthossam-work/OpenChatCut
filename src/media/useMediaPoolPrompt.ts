// Folder prompt state for the media pool (new folder, rename folder). It owns
// the open value, the submit guard and the focus restore, so the panel body
// keeps only the folder operations that call it.
import { useState } from 'react';
import type { MediaPromptState } from './MediaPoolDialogs';

interface UseMediaPoolPromptOptions {
  translate: (key: string) => string;
  setError: (message: string) => void;
  restoreFocus: () => void;
}

/** What a submit does with the typed value: ignore an empty field, refuse a
 *  slash when the prompt rejects it, otherwise hand the trimmed name over.
 *  Pure, so the guard is verifiable without a DOM. */
export type PromptSubmitDecision =
  | { kind: 'ignore' }
  | { kind: 'error'; message: string }
  | { kind: 'submit'; value: string };

export function promptSubmitDecision(
  rawValue: string,
  state: Pick<MediaPromptState, 'rejectSlash'> | null,
  translate: (key: string) => string,
): PromptSubmitDecision {
  const value = rawValue.trim();
  if (!state || !value) return { kind: 'ignore' };
  if (state.rejectSlash && value.includes('/')) {
    return { kind: 'error', message: translate('名称不能包含 /') };
  }
  return { kind: 'submit', value };
}

export function useMediaPoolPrompt({ translate, setError, restoreFocus }: UseMediaPoolPromptOptions) {
  const [state, setState] = useState<MediaPromptState | null>(null);
  const [value, setValue] = useState('');
  const open = (next: MediaPromptState) => {
    setValue(next.initialValue);
    setState(next);
  };
  const close = () => {
    setState(null);
    restoreFocus();
  };
  const submit = () => {
    const decision = promptSubmitDecision(value, state, translate);
    if (decision.kind === 'error') {
      setError(decision.message);
      return;
    }
    if (decision.kind !== 'submit' || !state) return;
    state.onSubmit(decision.value);
    close();
  };
  return { state, value, setValue, open, close, submit };
}
