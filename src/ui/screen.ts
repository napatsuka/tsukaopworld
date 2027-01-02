type Old = { webkitRequestFullscreen?: () => void; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
const doc = document as Document & Old, root = document.documentElement as HTMLElement & Old;
let wanted = true;
/** iPhones only give the whole screen to pages that were added to the home screen. */
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const UA = () => navigator.userAgent;
/** The little browser inside LINE, Instagram and the like. It has no whole screen, and asking for one can leave the page stuck. */
export const inApp = () => /\bLine\/|Instagram|FBAN|FBAV|FB_IAB|Twitter|TikTok|musical_ly|BytedanceWebview|MicroMessenger|KAKAOTALK|; wv\)/i.test(UA());
/** Address that opens this page in the phone's own browser. */
export function outside(ua = UA(), href = location.href) {
  const u = new URL(href); u.hash = ''; if (/\bLine\//i.test(ua)) { u.searchParams.set('openExternalBrowser', '1'); return u.href; }
  if (/Android/i.test(ua)) return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;action=android.intent.action.VIEW;end`; return 'x-safari-' + u.href;
}
export const canFill = () => !inApp() && !!(document.fullscreenEnabled || doc.webkitFullscreenEnabled);
const installed = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
export const isFull = () => !!(document.fullscreenElement || doc.webkitFullscreenElement) || installed();
let asked = -9999, refused = 0;
/** Fill the screen and turn it sideways where the browser allows that. Needs a tap or click. */
export function goWide() {
  wanted = true; if (isFull() || !canFill() || performance.now() - asked < 1500) return; asked = performance.now();
  const turn = () => { refused = 0; try { (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')?.catch(() => {}); } catch { /* stays as it is held */ } };
  try { if (root.requestFullscreen) root.requestFullscreen({ navigationUI: 'hide' }).then(turn).catch(() => { refused++; }); else root.webkitRequestFullscreen?.(); } catch { refused++; }
}
export function leaveFull() { wanted = false; try { if (document.exitFullscreen) document.exitFullscreen().catch(() => {}); else doc.webkitExitFullscreen?.(); } catch { /* already left */ } }
/** Browsers only fill the screen after a touch, so the very first one does it, and any later one brings it back. Not after it was left from the menu, and not if the browser keeps refusing. */
export function autoFill() { document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse' && wanted && refused < 3) goWide(); }, true); }
export const onFull = (f: () => void) => { for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, f); };

const scrolls = (t: EventTarget | null) => { for (let e = t as HTMLElement | null; e && e !== document.body && e.nodeType === 1; e = e.parentElement) { if (e.tagName === 'INPUT' || e.tagName === 'SELECT') return true; if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return true; } return false; };
/** The page itself never moves under a finger: no scrolling, bouncing, pinching or swiping back. Long menus still scroll. */
export function pinPage() {
  const o = { passive: false } as const, stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !scrolls(e.target)) stop(e); }, o);
  document.addEventListener('touchstart', e => { if ((e.target as Element).closest?.('#view, .touch')) stop(e); }, o);
  for (const g of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(g, stop, o);
  const home = () => { if (scrollX || scrollY) scrollTo(0, 0); }; addEventListener('scroll', home); window.visualViewport?.addEventListener('scroll', home); window.visualViewport?.addEventListener('resize', home);
}
