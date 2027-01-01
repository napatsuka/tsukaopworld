import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-700-italic.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import '@fontsource/barlow-condensed/latin-900-italic.css';
import '@fontsource/zen-kaku-gothic-new/500.css';
import '@fontsource/zen-kaku-gothic-new/700.css';
import '@fontsource/zen-kaku-gothic-new/900.css';
import '@fontsource/dela-gothic-one/400.css';
/** Faces drawn into canvases have to be there before the first stroke. `text` picks the Japanese subsets that are needed. */
export const loadFonts = (text: string) => { const t = [...new Set(text)].join(''); return Promise.race([Promise.allSettled([['600 20px "Barlow Condensed"', 'A0'], ['700 20px "Barlow Condensed"', 'A0'], ['italic 700 20px "Barlow Condensed"', 'A0'], ['italic 800 20px "Barlow Condensed"', 'A0'], ['italic 900 20px "Barlow Condensed"', 'A0'], ['700 20px "Zen Kaku Gothic New"', t], ['900 20px "Zen Kaku Gothic New"', t], ['20px "Dela Gothic One"', t]].map(([f, s]) => document.fonts.load(f, s))), new Promise(r => setTimeout(r, 6000))]); };
