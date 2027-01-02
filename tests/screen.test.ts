import { expect, test, vi } from 'vitest';
vi.stubGlobal('document', { documentElement: {}, addEventListener() {} });
const { outside } = await import('../src/ui/screen');
const at = 'https://example.com/game/?a=1#x', ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', droid = 'Mozilla/5.0 (Linux; Android 15; wv)';
test('LINE opens its own way out, on both kinds of phone', () => { for (const p of [ios, droid]) expect(outside(p + ' Safari Line/15.1.0', at)).toBe('https://example.com/game/?a=1&openExternalBrowser=1'); });
test('Instagram goes to Safari on iPhone and to the chosen browser on Android', () => { expect(outside(ios + ' Instagram 350.0', at)).toBe('x-safari-https://example.com/game/?a=1'); expect(outside(droid + ' Instagram 350.0', at)).toBe('intent://example.com/game/?a=1#Intent;scheme=https;action=android.intent.action.VIEW;end'); });
