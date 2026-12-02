// Contraseña temporal para las cuentas que se crean sin email (tarea 030): se muestra una sola vez y la persona
// la cambia desde el panel. Nunca se guarda ni se loguea (Better Auth guarda solo el hash).
import { randomInt } from 'node:crypto';

// Sin caracteres que se confunden al dictarla o copiarla a mano (0/O, 1/l/I).
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Cuatro bloques de cuatro: "Xk7p-9mQa-…" (16 caracteres al azar, ~92 bits). */
export function temporaryPassword(): string {
  const blocks = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  );
  return blocks.join('-');
}
