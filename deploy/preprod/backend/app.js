// Entry point para cPanel Node.js App (Application startup file: app.js)
// Mantiene la misma lógica que src/server.js pero en la raíz para que cPanel lo encuentre.

require('dotenv').config();

const expressApp = require('./src/app');

const PORT = process.env.PORT || 3001;

expressApp.listen(PORT, () => {
  console.log(`[pre-prod] API escuchando en puerto ${PORT}`);
});
