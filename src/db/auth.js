// Ingreso de la demo: cuentas de prueba sin confirmación por correo ni recuperación.
// El rol vive en la tabla de usuarios y no se puede elegir desde ningún formulario.
import { getState, setSessionUserId, DomainError } from './store.js'
import { hashPassword } from './seed.js'

export function login(email, password) {
  const db = getState()
  const user = db.users.find((u) => u.email === String(email || '').trim().toLowerCase())
  if (!user || user.passwordHash !== hashPassword(String(password || '')))
    throw new DomainError('BAD_CREDENTIALS', 'El correo o la contraseña no coinciden. Revisalos y probá de nuevo.')
  setSessionUserId(user.id)
  return user
}

export function logout() {
  setSessionUserId(null)
}

export const homeFor = (role) => ({ paciente: '/portal', recepcion: '/equipo/solicitudes', profesional: '/equipo', direccion: '/equipo' })[role] || '/'
