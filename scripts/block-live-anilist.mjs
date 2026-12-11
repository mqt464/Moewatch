const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === 'anilist.co' || url.hostname.endsWith('.anilist.co')) {
    throw new Error(`Live AniList access blocked during offline verification: ${url.hostname}`);
  }
  return originalFetch(input, init);
};
