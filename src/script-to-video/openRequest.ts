// Lets any editor surface (media-pool toolbar, menus) open the Script → Video
// wizard without threading a callback through every panel; ScriptToVideoHost
// (mounted once by the editor workspace) subscribes. Mirrors app/settingsRequest.
const OPEN_EVENT = 'openchatcut:open-script-to-video';

export function requestScriptToVideo(topic?: string): void {
  window.dispatchEvent(new CustomEvent<{ topic?: string }>(OPEN_EVENT, { detail: { topic } }));
}

/** Subscribe to open requests; returns the unsubscribe function. */
export function onScriptToVideoRequest(handler: (topic: string | undefined) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<{ topic?: string }>).detail?.topic);
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}
