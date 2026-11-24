/**
 * Lazily mount the background-removal status overlay into document.body the
 * first time a removal starts, so no editor layout file has to host it.
 */
let mounted = false;

export function mountRemovalStatus(): void {
  if (mounted || typeof document === 'undefined') return;
  mounted = true;
  void Promise.all([import('react'), import('react-dom/client'), import('./BackgroundRemovalStatus')])
    .then(([react, client, status]) => {
      const host = document.createElement('div');
      host.dataset.ccBackgroundRemoval = '';
      document.body.appendChild(host);
      client.createRoot(host).render(react.createElement(status.BackgroundRemovalStatus));
    })
    .catch((error: unknown) => {
      mounted = false;
      console.warn('[background-removal] status overlay failed to load', error);
    });
}
