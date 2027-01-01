type Old = { webkitRequestFullscreen?: () => void; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
const doc = document as Document & Old, root = document.documentElement as HTMLElement & Old;
let wanted = true;
/** iPhones only give the whole screen to pages that were added to the home screen. */
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canFill = () => !!(document.fullscreenEnabled || doc.webkitFullscreenEnabled);
const installed = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
export const isFull = () => !!(document.fullscreenElement || doc.webkitFullscreenElement) || installed();
/** Fill the screen and turn it sideways where the browser allows that. Needs a tap or click. */
export function goWide() {
  wanted = true; const turn = () => { try { (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')?.catch(() => {}); } catch { /* stays as it is held */ } };
  if (isFull() || !canFill()) return; try { if (root.requestFullscreen) root.requestFullscreen({ navigationUI: 'hide' }).then(turn).catch(() => {}); else root.webkitRequestFullscreen?.(); } catch { /* play in the window */ }
}
export function toggleFull() { if (document.fullscreenElement || doc.webkitFullscreenElement) { wanted = false; if (document.exitFullscreen) document.exitFullscreen().catch(() => {}); else doc.webkitExitFullscreen?.(); } else goWide(); }
/** Back into the game: also back to the whole screen, unless it was left on purpose. */
export const refill = () => { if (wanted) goWide(); };

const scrolls = (t: EventTarget | null) => { for (let e = t as HTMLElement | null; e && e !== document.body && e.nodeType === 1; e = e.parentElement) { if (e.tagName === 'INPUT' || e.tagName === 'SELECT') return true; if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return true; } return false; };
/** The page itself never moves under a finger: no scrolling, bouncing, pinching or swiping back. Long menus still scroll. */
export function pinPage() {
  const o = { passive: false } as const, stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !scrolls(e.target)) stop(e); }, o);
  document.addEventListener('touchstart', e => { if ((e.target as Element).closest?.('#view, .touch')) stop(e); }, o);
  for (const g of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(g, stop, o);
  const home = () => { if (scrollX || scrollY) scrollTo(0, 0); }; addEventListener('scroll', home); window.visualViewport?.addEventListener('scroll', home); window.visualViewport?.addEventListener('resize', home);
}
