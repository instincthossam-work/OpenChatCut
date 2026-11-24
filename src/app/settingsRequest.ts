// Lets UI outside the editor shell (e.g. the media-pool "Generate image" dialog)
// ask the editor to open Settings on a vendor page without threading a callback
// through every panel. The editor subscribes in useEditorWorkspaceDialogs.
const OPEN_SETTINGS_EVENT = 'openchatcut:open-settings';

/** Ask the open editor to show Settings, optionally on a vendor page key such as 'llm/antigravity'. */
export function requestOpenSettings(route?: string): void {
  window.dispatchEvent(new CustomEvent<{ route?: string }>(OPEN_SETTINGS_EVENT, { detail: { route } }));
}

/** Subscribe to open-settings requests; returns the unsubscribe function. */
export function onOpenSettingsRequest(handler: (route: string | undefined) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<{ route?: string }>).detail?.route);
  window.addEventListener(OPEN_SETTINGS_EVENT, listener);
  return () => window.removeEventListener(OPEN_SETTINGS_EVENT, listener);
}
