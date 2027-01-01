/** Heat needed for each star. */
export const STAR_AT = [0, 10, 45, 100, 180, 290, 420];
export const starsFor = (heat: number) => { let s = 0; for (let i = 1; i < STAR_AT.length; i++) if (heat >= STAR_AT[i]) s = i; return s; };
