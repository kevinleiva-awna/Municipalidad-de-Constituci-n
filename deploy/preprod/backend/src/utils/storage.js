// Storage local — reemplazo de Cloudinary para pre-prod en cPanel.
// Las imágenes se guardan en disco dentro del Application Root del backend,
// y se sirven vía Express como /uploads/*. El campo `req.file.path` se
// rescribe con la URL pública para que el controller siga funcionando igual.

const multer = require('multer');
const path = require('path');
const fs = require('fs');

const UPLOAD_DIR = path.resolve(
  process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads')
);

// URL pública base con la que se servirán las imágenes. Si no se setea,
// devuelve rutas relativas (`/uploads/...`) — útil si frontend y backend
// comparten dominio. Si están en hosts distintos, setear con el dominio del backend.
const PUBLIC_BASE_URL = (process.env.UPLOAD_PUBLIC_BASE_URL || '/uploads').replace(/\/+$/, '');

// Asegura que el directorio existe al levantar la app.
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename:    (req, file, cb) => {
    const ext  = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const safe = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, safe);
  },
});

const fileFilter = (req, file, cb) => {
  const permitidos = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!permitidos.includes(file.mimetype)) {
    return cb(new Error('Tipo de imagen no permitido (jpg/png/webp)'));
  }
  cb(null, true);
};

const multerInstance = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

// Wrapper para que tras procesar el upload, `req.file.path` quede como URL pública,
// imitando el comportamiento que tenía multer-storage-cloudinary.
function single(fieldName) {
  const inner = multerInstance.single(fieldName);
  return (req, res, next) => inner(req, res, (err) => {
    if (err) return next(err);
    if (req.file && req.file.filename) {
      req.file.path = `${PUBLIC_BASE_URL}/${req.file.filename}`;
    }
    next();
  });
}

module.exports = {
  upload: { single },
  UPLOAD_DIR,
  PUBLIC_BASE_URL,
};
