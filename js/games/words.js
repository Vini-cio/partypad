// Christmas words for the drawing and impostor games.

export const DRAW_WORDS = [
  'árbol de navidad', 'reno', 'muñeco de nieve', 'regalo', 'estrella', 'campana', 'calcetín', 'vela', 'galleta',
  'bastón de caramelo', 'trineo', 'chimenea', 'bola de nieve', 'turrón', 'papá noel', 'elfo', 'corona', 'belén',
  'camello', 'rey mago', 'ángel', 'copo de nieve', 'pingüino', 'oso polar', 'bufanda', 'gorro', 'guantes', 'uvas',
  'polvorón', 'zambomba', 'pandereta', 'muérdago', 'piña', 'cascanueces', 'iglú', 'esquí', 'patines', 'castañas',
  'chocolate caliente', 'lazo', 'luces', 'calendario de adviento', 'tambor', 'osito de peluche', 'tren de juguete',
  'bicicleta', 'roscón', 'pavo', 'champán', 'carbón', 'cabalgata', 'trompeta', 'gorro de lana', 'guirnalda',
  'casa de jengibre', 'polo norte', 'carta', 'cartero real', 'estrella fugaz', 'abeto', 'bola del árbol',
  'pastor', 'oveja', 'buzón', 'nieve', 'abrigo', 'sorteo de lotería', 'confeti', 'reloj', 'cotillón',
];

export const IMPOSTOR_WORDS = [
  { cat: 'Comida de Navidad', words: ['turrón', 'polvorón', 'mazapán', 'roscón de Reyes', 'pavo asado', 'uvas', 'gambas', 'cordero', 'turrón de chocolate', 'sopa de marisco'] },
  { cat: 'Personajes navideños', words: ['Papá Noel', 'reno', 'elfo', 'Rey Mago', 'pastor', 'ángel', 'muñeco de nieve', 'cartero real', 'Grinch', 'Mamá Noel'] },
  { cat: 'Decoración', words: ['árbol de Navidad', 'espumillón', 'bola del árbol', 'estrella', 'belén', 'luces', 'corona de puerta', 'muérdago', 'calcetín en la chimenea', 'guirnalda'] },
  { cat: 'Regalos', words: ['bicicleta', 'videoconsola', 'calcetines', 'perfume', 'pijama', 'libro', 'peluche', 'patines', 'puzle', 'móvil nuevo'] },
  { cat: 'Lugares', words: ['Polo Norte', 'pista de esquí', 'chimenea', 'cabalgata', 'mercadillo navideño', 'casa de la abuela', 'centro comercial', 'Puerta del Sol', 'iglú', 'pista de hielo'] },
  { cat: 'Cosas que se hacen en Navidad', words: ['cantar villancicos', 'abrir regalos', 'comer las uvas', 'envolver regalos', 'patinar sobre hielo', 'ver la cabalgata', 'escribir la carta', 'poner el árbol', 'brindar', 'hacer un muñeco de nieve'] },
  { cat: 'Bebidas', words: ['chocolate caliente', 'cava', 'sidra', 'ponche', 'café con leche', 'zumo de naranja', 'leche para Papá Noel', 'vino caliente'] },
  { cat: 'Ropa de invierno', words: ['bufanda', 'gorro de lana', 'guantes', 'jersey feo de Navidad', 'abrigo', 'botas de nieve', 'orejeras', 'pijama de renos'] },
];

// Lowercase, no accents, only letters, numbers and single spaces.
export function normalize(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\b(el|la|los|las|un|una|de|del)\b/g, ' ')
    .replace(/\s+/g, '')
    .trim();
}

export function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}

// 'yes' | 'close' | 'no'
export function checkGuess(guess, word) {
  const g = normalize(guess), w = normalize(word);
  if (!g) return 'no';
  if (g === w) return 'yes';
  const tol = w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0;
  const dist = levenshtein(g, w);
  if (dist <= tol) return tol === 2 && dist === 2 ? 'close' : 'yes'; // one typo still counts
  if (dist <= tol + 1) return 'close';
  return 'no';
}

export function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
