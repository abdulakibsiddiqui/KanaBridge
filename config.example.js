// Copy this pattern into a `config.js` file (or inject at deploy time)
// and include it before app.js in index.html:
//
// <script src="config.js"></script>
// <script src="data.js"></script>
// <script src="app.js"></script>

window.KANABRIDGE_CONFIG = {
  // When you deploy a backend, point this to your translation endpoint.
  // The frontend will POST { text, direction } and expect JSON:
  // { translation, romaji, note, englishMeaning, source }
  translateApi: "/api/translate"
};
