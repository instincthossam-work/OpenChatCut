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
    const trimmed = value.trim();
    if (!state || !trimmed) return;
    if (state.rejectSlash && trimmed.includes('/')) {
      setError(translate('名称不能包含 /'));
      return;
    }
    state.onSubmit(trimmed);
    close();
  };
  return { state, value, setValue, open, close, submit };
}
