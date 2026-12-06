// Example endpoint configuration for a future server-backed Translator.
// This course app does not load this file. Never put API credentials in browser code.

window.KANABRIDGE_CONFIG = {
  // When you deploy a backend, point this to your translation endpoint.
  // The frontend will POST { text, direction } and expect JSON:
  // { translation, romaji, note, englishMeaning, source }
  translateApi: "/api/translate"
};
