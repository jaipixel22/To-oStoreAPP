// Node 18 no expone la Web Crypto API como global, pero el build de la PWA
// (workbox-build -> serialize-javascript) asume que `crypto` existe.
// Este preload lo define en el proceso real antes de que Vite arranque.
if (!globalThis.crypto) {
  globalThis.crypto = require('node:crypto').webcrypto;
}
