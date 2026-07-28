function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.rol)) {
      return res.status(403).json({ error: 'Sin permisos para esta acción' });
    }
    next();
  };
}

// Quién puede ver borradores, el nombre del funcionario que creó un evento y la
// cartelera sin recorte de mes. Ojo: un CIUDADANO autenticado NO es gestor — es
// fácil equivocarse y usar `req.user` como sinónimo de "puede ver todo".
function esGestor(user) {
  return !!user && (user.rol === 'ADMIN' || user.rol === 'FUNCIONARIO');
}

// El export por defecto sigue siendo la función: los `require` existentes en los
// archivos de rutas no cambian.
module.exports = allowRoles;
module.exports.allowRoles = allowRoles;
module.exports.esGestor = esGestor;
