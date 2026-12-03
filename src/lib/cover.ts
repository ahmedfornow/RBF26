const SALLA = 'https://cdn.salla.sa/';

/** Two sizes only, so the list, the book page and the 3D booth share the same downloads. */
export type CoverSize = 128 | 480;

/** Salla's image server resizes on request: about 4 KB for a thumbnail instead of up to 1 MB. */
export const coverUrl = (url: string, width: CoverSize) =>
  url.startsWith(SALLA) && !url.includes('/cdn-cgi/')
    ? url.replace(SALLA, `${SALLA}cdn-cgi/image/fit=scale-down,width=${width},format=auto/`) : url;

/** Salla allows its images to be drawn in 3D, but only if every request for them asks the same way. */
export const coverCors = (url: string) => (url.startsWith(SALLA) ? 'anonymous' as const : undefined);
