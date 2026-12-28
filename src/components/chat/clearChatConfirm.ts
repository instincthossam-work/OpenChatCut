/**
 * Two-step chat-history clearing (same pattern as scenes / versions /
 * caption presets): the trash button sits in the chat header next to the
 * collapse toggle, so a single stray click must not wipe the whole
 * conversation. First click arms, a second click while armed clears.
 */
export function nextClearChatConfirm(armed: boolean): {
  armed: boolean;
  shouldClear: boolean;
} {
  return armed
    ? { armed: false, shouldClear: true }
    : { armed: true, shouldClear: false };
}
