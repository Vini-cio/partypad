# 🎮 PartyPad

Minijuegos para jugar en grupo: la **tele (o el ordenador) es la consola** y cada **móvil es un mando**.
Abres la página en la pantalla grande, cada uno escanea el QR y a jugar. Sin apps, sin cuentas y sin servidor propio.

## Cómo funciona

- **100 % estático**: HTML, CSS y JS sin build. Se sirve tal cual desde GitHub Pages.
- **Tiempo real por WebRTC** con [PeerJS](https://peerjs.com/): la tele abre una sala (un peer con id `partypad-v1-ABCD`)
  y los móviles se conectan **directamente** a ella. El servidor público gratuito de PeerJS solo se usa para el primer contacto.
- **Física** con [planck.js](https://github.com/piqnt/planck.js) (Box2D en JavaScript, licencia MIT), copiado en `js/vendor/`
  y usado desde `js/games/phys.js` en la torre de regalos, el balancín, el turrón, los bolos y la catapulta. La calcula solo la tele.
- **La tele manda**: lleva todo el estado del juego y lo dibuja en un `<canvas>`. Los móviles solo envían toques y
  joystick, y muestran la pantalla de mando que la tele les pide.
- Si un móvil se desconecta (recarga, wifi), tiene **15 s** para volver con su color y sus puntos.
- **Se vota el juego**: cada uno vota desde su móvil (puede cambiar el voto). La votación dura 20 s desde el primer voto,
  o 3 s cuando ya han votado todos; gana el más votado y, si hay empate, se sortea con una ruleta en la tele.
  La corona 👑 la lleva quien va primero en el marcador total.
- Estilo cartoon propio: cada jugador es un personaje redondo (con su color y accesorio) que parpadea, salta y reacciona.
  Efectos de partículas, confeti, temblor de pantalla y **sonidos chiptune sintetizados con WebAudio** (sin ficheros de audio).
  Los navegadores solo permiten sonido tras un clic o una tecla, por eso la tele muestra el botón «Activar sonido».
- **Foto del jugador**: al unirse se puede hacer una foto o elegirla de la galería. El móvil la recorta a 160×160
  (o menos, hasta quedar por debajo de ~12 KB) y la manda a la tele en trozos pequeños por la misma conexión WebRTC
  (un único mensaje grande rompía la conexión en algunos móviles con fotos de la galería): no pasa por ningún servidor ni se guarda en ningún sitio
  (solo en el propio móvil, para no tener que elegirla otra vez).
- **Edición Navidad** 🎄: nieve, gorros de Papá Noel, luces, cascabeles y Jingle Bells al ganar. Se activa sola según la fecha del
  dispositivo que hace de tele, del 1 de diciembre al 7 de enero; se fuerza con `?navidad=1` o se quita con `?navidad=0`.

```
index.html          pantalla de la tele: sala, QR, lista de jugadores, bucle de juego
play.html           mando del móvil: unirse, botón grande, joystick
js/host.js          lógica de la tele (sala, jugadores, puntos, cuenta atrás, cambio de pantallas)
js/results.js       escena de resultados (podio, confeti, marcador)
js/controller.js    lógica del mando
js/audio.js         efectos de sonido sintetizados
js/net.js           constantes compartidas (prefijo de sala, colores…)
js/games/gfx.js     utilidades de dibujo: texto con borde, paneles, estrellas, easing
js/games/fx.js      partículas, confeti, textos flotantes, temblor y destellos
js/games/buddy.js   los personajes (con foto y gorro opcionales)
js/games/words.js   palabras navideñas y comprobación de respuestas (sin tildes, con alguna errata)
js/theme.js         tema de temporada (Navidad)
js/games/<juego>.js un fichero por minijuego
```

## Juegos incluidos

| Juego | Mando | Idea |
|---|---|---|
| 🎨 Pinturillo navideño | dibujar / escribir | Uno dibuja en su móvil y aparece en directo en la tele; los demás escriben qué es (mín. 2) |
| 🕵️ El impostor navideño | carta secreta y votos | Todos tienen la misma palabra menos el impostor; pistas en voz alta, debate y votación (mín. 3) |
| 🎁 Lluvia de regalos | joystick + ⤴️ | Atrapa los regalos del trineo (+1), la estrella dorada (+3) y esquiva el carbón (−2) |
| 🏃 Carrera de dedos | botón | Toca sin parar: el primero en llegar a la meta gana |
| ⚡ Reflejos | botón | Toca cuando salga «¡TOCA!» en verde; cuidado con las trampas («¡TOMATE!») |
| ⭐ Caza estrellas | joystick + 💨 | Recoge estrellas (la dorada vale 3) y embiste a los demás para robárselas |
| 🧠 Quiz navideño | 4 botones de colores | 8 preguntas de Navidad; cuanto más rápido aciertas, más puntos |
| 🎭 Mímica navideña | carta / escribir | Uno representa sin hablar lo que le sale; los demás escriben qué es (mín. 2) |
| 🤐 Palabra prohibida | carta con botones | Por equipos: describe sin decir las palabras prohibidas; el otro equipo vigila y pulsa 🚨 (mín. 4) |
| ✍️ Completa la frase | escribir y votar | Completa la frase navideña con lo más gracioso; votación anónima (mín. 3) |
| 🤥 ¿Verdad o trola? | escribir y votar | Escribe una anécdota verdadera o inventada; los demás adivinan si es verdad (mín. 3) |
| 🎁 Amigo invisible de mentira | carta y votos | Véndele a todos en voz alta el regalo absurdo que te ha tocado; gana el mejor vendedor (mín. 3) |
| ☃️ Guerra de bolas de nieve | joystick + ❄️ | Lanza bolas hacia donde miras y escóndete tras los fuertes; cada impacto es un punto |
| 🛷 Trineo cuesta abajo | joystick + ⤴️ | Esquiva árboles y rocas, salta y recoge regalos; cada vez más rápido |
| 🗼 Torre de regalos | botón por turnos | Física de verdad: suelta el regalo de la grúa sobre la pila (cajas anchas, altas y bolas que ruedan); si se cae algo en tu turno pierdes un ❤️ (hay dos) |
| 🎳 Bolos de muñecos | joystick + mantén 🎳 | Todos a la vez, cada uno en su pista, con física: coloca la bola, mantén 🎳 (barra de fuerza), apunta y suelta. Pleno +5, semipleno +3 |
| 🍫 Saca el turrón | joystick + ✋ por turnos | Torre de turrones con física: elige uno, mantén ✋ para sacarlo poco a poco (los que cargan peso hacen temblar la torre) y ponlo arriba. Quien la tire pierde |
| 🦌 Simón de los renos | 4 botones de colores | Repite la secuencia que hacen los renos en la tele; un fallo y fuera |
| 🍇 Las 12 uvas | botón | Toca justo en cada campanada (los cuartos no cuentan); más puntos cuanto más preciso |
| 🦌 Vuelo de renos | botón | Aletea entre las chimeneas; cada una que pasas es un punto |
| 🏎️ Derrape | joystick + 🔥 | Coches en un circuito ovalado que aceleran solos: apunta el joystick hacia donde quieras ir (suelto, sigue la pista) y usa el turbo; 4 vueltas |
| 🏃 Carrera de plataformas | joystick + ⤴️ | Corre y salta los huecos hasta la meta; si caes, vuelves a la última plataforma |
| 🐧 Pingüinos cuesta arriba | izquierda / derecha | Alterna los pies para subir la cuesta; repetir pie te hace resbalar |
| 🌋 ¡Que sube la lava! | joystick + ⤴️ | Sube de plataforma en plataforma antes de que te alcance la lava; el último en pie gana |
| ☄️ Lluvia de meteoritos | joystick + 💨 | Sal del círculo rojo antes de que caiga el meteorito; el último en pie gana |
| 🪢 La comba | botón | Salta justo cuando la cuerda llega a tus pies; cada vez más rápido |
| 🛏️ Pelea de almohadas | joystick + 🛏️ | Golpea con la almohada a quien tengas delante; cada golpe es un punto |
| 🥋 Sumo en el hielo | joystick + 💥 | Embiste para echar a los demás de un témpano resbaladizo que se encoge |
| 🧨 Petardos | joystick + 🧨 | Laberinto con cajas: los petardos explotan en cruz y algunas cajas esconden mejoras |
| 🎨 Guerra de pintura | joystick + 💦 | Pinta el suelo al moverte y lanza bombas de pintura; gana quien más pinte |
| 🗺️ Territorio | joystick + ⚡ | Sal de tu zona, rodea terreno y vuelve para quedártelo; si pisan tu estela, la pierdes, y sin tierra quedas fuera |
| 🟥 Baldosas de colores | joystick + 💨 | Ponte en el color que dice la tele antes de que caigan las demás baldosas |
| 🧊 Hielo fino | joystick + ⤴️ | El hielo se agrieta si te quedas quieto; salta los agujeros |
| ⛄ Bola de nieve gigante | joystick + 💨 | Rueda por la nieve para crecer; al chocar, la bola grande le roba a la pequeña |
| ⚖️ El balancín | joystick + ⤴️ | Física de verdad: el balancín gira con el peso de todos, os empujáis al chocar y los regalos resbalan y las bolas ruedan: sáltalos o te tiran |
| ⚽ Fútbol en la nieve | joystick + 🦶 | Dos equipos: conduce el balón corriendo hacia él y chuta hacia donde miras |
| 🏒 Hockey a cuatro bandas | joystick + 💥 | Cada lado de la pista es la portería de alguien; cada gol encajado quita una vida |
| 🏀 Canasta navideña | botón | Toca cuando la barra de fuerza esté en verde; en el centro es triple |
| 🔥 Voleibol caliente | joystick + ⤴️ | Dos equipos y una pelota en llamas que se acelera; si cae en tu campo, punto para el rival |
| 🏰 Catapulta de regalos | joystick + 🎁 | Apunta la parábola y lanza regalos contra castillos de hielo, madera y cajas con física: tira a los muñecos (3 pts) y la estrella (5 pts) |
| 🎯 Diana rápida | joystick + 🎯 | Mueve tu mirilla y acierta las bolas antes que nadie; la estrella vale 3 y el carbón resta |
| 🧶 Jersey gemelo | botones de colores | Encuentra entre cuatro el jersey idéntico al modelo; desde la ronda 6 el modelo se esconde |
| 🎅 El gorro trilero | botones numerados | El regalo se esconde bajo un gorro, los gorros se mezclan y adivinas dónde quedó |
| 💡 Cuenta luces | botones numerados | Las luces del árbol se encienden un instante: ¿cuántas había? Luego, solo las de un color |
| 🧊 Puente de hielo | ⬆️ / ⬇️ | Cruza saltando por placas de hielo; solo una por fila aguanta y los agujeros quedan a la vista |
| 🥛 Bandeja de leche | joystick + ⚖️ | Lleva vasos a Papá Noel sin acelerar ni frenar de golpe; cada entrega suma un vaso más |
| 🌀 Laberinto de bolas | joystick + ✋ | Haz rodar tu bola por el laberinto hasta el árbol sin caer en los agujeros; tres laberintos |
| 🎣 Pesca en el hielo | botón | Toca cuando se hunda el flotador; los peces grandes pelean y hay que tocar rápido |
| 👻 Fantasma pilla-pilla | joystick + 💨 | El fantasma persigue al resto y quien es tocado se convierte; cada segundo como persona puntúa |

### 🎉 Fiesta de minijuegos

Minijuegos cortos al estilo de las fiestas de minijuegos de consola, en versión propia y navideña.

| Juego | Mando | Idea |
|---|---|---|
| 🎈 Globo navideño | Inflar / Plantarse | Infla tu globo para sumar puntos, pero cada uno revienta en un punto secreto; plántate a tiempo |
| 🧨 Petardo caliente | joystick + 💨 | Pasa el petardo tocando a otro antes de que explote; el último en pie gana (mín. 2) |
| ⏱️ Clava el tiempo | botón | Para el reloj justo en los segundos que pide la tele; la cuenta se esconde a mitad |
| 🪢 Tira y afloja | botón | Dos equipos tocan sin parar para arrastrar la cuerda; si juegas solo, contra los duendes |
| 🚪 Puertas de la suerte | botones numerados | Elige una puerta del calendario de Adviento; detrás de una hay carbón y quien la abre queda fuera |
| 🧝 Aplasta duendes | cuadrícula 3×3 | Toca la chimenea por la que asoma el duende (+1); el dorado vale 3 y Papá Noel resta 2 |
| 🏔️ Escalada al pico | joystick + ⤴️ | Pantalla dividida: cada uno trepa por su carril (los mismos salientes para todos); desde la mitad, cada saliente se agrieta al pisarlo y a la tercera se rompe. El primero en la cumbre gana |
| 🔦 Laberinto a oscuras | joystick + 💨 | Pantalla dividida: el mismo laberinto para todos, pero cada uno solo ve lo que alumbra su linterna. Busca los regalos (las estrellas valen 3) |

Los juegos de pantalla dividida reparten la tele según cuántos jueguen: 1 entera, 2 mitades, 3-4 cuartos, 5-6 en
3 × 2 y 7-8 en 4 × 2 (la escalada usa un carril por jugador hasta 4). El resto de juegos son de una pantalla para todos.

## La noche de juegos

- **Votación**: cada móvil vota el siguiente juego. Cuando todos han votado (o se acaba el tiempo), la tele hace el
  sorteo: una ruleta recorre los juegos votados y se para en el ganador (si hay empate, gira solo entre los empatados).
  Si solo hay un jugador no hay votación ni sorteo: el juego que elige empieza al momento. Si todos votan el mismo, tampoco hay sorteo.
  Los juegos de enfrentarse (bolas de nieve, almohadas, sumo, fútbol, voleibol, hockey, petardos, bola gigante)
  piden al menos 2 jugadores. La opción **🎲 Sorpresa** elige un juego
  al azar, primero entre los que aún no se han jugado. Los juegos ya jugados salen marcados con ✓ en la tele y en el móvil.
- **Sacar a un jugador**: en la tele, toca su ficha en la sala y confirma. Su móvil lo avisa y no se reconecta solo (puede volver a entrar a mano).
- **Por equipos** (⚙️ Ajustes → Modo de juego): cada jugador es 🔴 o 🔵 (se reparten solos, cada uno puede cambiarse
  desde su móvil y la tele tiene 🔀 Mezclar). En fútbol, vóley y tira y afloja juega cada equipo junto; en el resto cada
  uno juega a lo suyo y la ronda (🏆) es para el equipo con mejor media de puntos. Un aro de color bajo cada muñeco
  dice de qué equipo es, y el podio final anuncia el equipo ganador.
- **¡FIN!**: al acabar cada juego, el último momento se ve a cámara lenta con el ganador antes de los resultados.
- **¡Listo!**: antes de cada juego la tele lo presenta con un tutorial animado (un móvil dibujado y un pulgar que mueve el
  joystick, pulsa o mantiene el botón, paso a paso) y cada móvil muestra los mismos pasos; cada uno
  pulsa «✋ ¡Listo!» y la cuenta atrás empieza cuando están todos (o a los 20 s).
- **⚙️ Ajustes** (en la tele, se guardan en ese navegador): juegos cortos (×0,6), normales o largos (×1,5), y quitar
  los juegos que no queráis; los quitados no salen ni en la votación ni en Sorpresa.
- **Sin cortes**: el móvil y la tele piden no apagar la pantalla. Si un móvil pierde la conexión (pantalla bloqueada,
  cambio de app, recargar la página) vuelve a entrar solo y conserva color y puntos; tras 15 s fuera sale del juego en
  curso y entra en el siguiente, y la tele le guarda el sitio 30 minutos (sale en gris con 💤).
- **👒 Tu look**: al unirte (o desde el menú del móvil) eliges gorro (Papá Noel, cuernos de reno, elfo, lana, chistera
  o ninguno) y complemento (bufanda, gafas de sol, nariz de reno, pajarita); se ve en todos los juegos.
- **🏆 Podio final**: el botón de la tele (aparece tras el primer juego) muestra el podio con los puntos de toda la noche
  y los premios (más victorias, siempre en el podio, gran remontada, farolillo rojo). «Nueva partida» pone todo a cero.
- **Desde el móvil**: el primer jugador de la sala tiene en la votación y en los resultados un botón para abrir el podio
  final en la tele; desde el podio cualquiera puede volver al menú.
- **Salir de un juego**: en la tele, el botón «🏠 Salir al menú» corta el juego en curso (pide confirmación y no puntúa).
- **Sonido y vibración en el móvil**: cada botón hace clic y vibra; suena al empezar el juego, cuando te toca, al votar,
  con los golpes del juego y al ganar. 🔊 en el menú del móvil lo silencia. Android vibra siempre; el iPhone no tiene
  vibración en Safari, pero desde iOS 18 da un toque háptico al pulsar.
- **Pausa tras los resultados**: el botón del móvil para volver al menú se bloquea 6 segundos (y la tele ignora antes
  ese aviso), y los votos de los primeros 1,5 s del menú no cuentan. Así quien sigue aporreando la pantalla no se salta
  quién ha ganado.
- **🎵 Música**: villancico original de fondo en la tele (campanas, bajo y cascabeles con WebAudio) mientras se elige
  juego y en los resultados; se calla durante los juegos. El botón 🎵 la quita y se recuerda.
- **El móvil, en horizontal**: todos los mandos están pensados para el móvil tumbado. En Android, al unirse pasa a
  pantalla completa y se bloquea en horizontal. Si la pantalla se queda en vertical (giro automático bloqueado o
  iPhone), todo se dibuja girado 90° desde que te unes (menú, mandos, resultados) y basta con tumbar el móvil; solo las
  pantallas de escribir se quedan en vertical, porque el teclado sale en vertical. El doble toque y el pellizco no
  hacen zoom (el iPhone ignora `user-scalable=no`, así que se bloquea por código en `controller.js`).
- **En la tele**, la lista de juegos se desplaza a mano (rueda, arrastrar o táctil) y se filtra con las pestañas de categoría.

## Probarlo en local

```bash
python3 -m http.server 8000
```

- Tele: `http://localhost:8000/`
- Móvil en la misma wifi: `http://<IP-de-tu-ordenador>:8000/play.html?c=ABCD` (el QR apunta a `localhost`, que el móvil
  no alcanza; para probar desde el móvil abre la tele con la IP, por ejemplo `http://192.168.1.20:8000/`).
- O simplemente abre `play.html` en otra pestaña o ventana del navegador.

## Publicar en GitHub Pages

1. Sube el repo a GitHub.
2. *Settings → Pages → Deploy from a branch → `main` / root*.
3. Abre `https://<usuario>.github.io/partypad/` en la tele.

## Añadir un juego

Crea `js/games/miJuego.js` y añádelo a `GAMES` en `js/host.js`:

```js
export default {
  id: 'mijuego', name: 'Mi juego', emoji: '🎯', color: '#ff8c42',
  desc: 'Explicación de una línea que sale en el menú y en la cuenta atrás.',
  controls: 'tap',        // 'tap' (botón grande), 'stick' (joystick + botón) o 'custom' (ver abajo)
  minPlayers: 1,          // opcional
  tapLabel: '¡YA!',       // texto del botón (tap) · aLabel / hint para 'stick'

  create(api) {           // api.players = [{ id, name, color, style, seed }], api.sendTo(id, msg), api.finish(ranking)
    return {
      input(pid, msg) {},  // msg.k = 'tap' | 'stick' (msg.x, msg.y en -1..1) | 'a'
      update(dt) {},       // dt en segundos; llama a api.finish([{ id, label }, …]) en orden de clasificación
      draw(g, w, h) {},    // dibuja en el canvas de la tele
      leave(pid) {},       // opcional: un jugador se fue para siempre
      screenFor(pid) {},   // opcional ('custom'): la pantalla que debe mostrar ese móvil ahora mismo
    };
  },
};
```

En `api.finish` cada fila puede llevar `pts` (puntos propios) o `score` (empates: mismo `score`, mismo puesto).
Pantallas de móvil disponibles para `screenFor` y `api.sendTo`:

- `msg` `{ text, sub }`, `tap` `{ label }`, `stick` `{ a, hint }`, `draw` `{ word, time }`
- `guess` `{ prompt, hint, placeholder, button, long }` → manda `{ k: 'guess', text }`
- `card` `{ title, card: { label, word, sub, list, color }, open, button | buttons: [{ label, k, color }] }` → manda `{ k }`
- `vote` `{ title, options: [{ id, name, color }], cols }` → manda `{ k: 'vote', id }` (`cols: 1` para frases largas)
- `pads` `{ title, sub, pads: [{ label, icon, color }], lock }` → manda `{ k: 'pad', i }`
- y los mensajes `toast` y `vibrate`.

Cada juego lleva `cat: 'social'` o `'accion'`, que es la sección en la que aparece en la tele y en el móvil. Los que son
navideños de verdad se listan en `XMAS_GAMES` (`js/host.js`) y salen en la sección «🎄 Navideños»: la primera en temporada
y la última el resto del año. `js/games/kit.js` tiene ayudas para los juegos de acción (encajar el mundo, marcador,
temporizador y clasificación de los juegos de eliminación) y `scaled(n)`, que ajusta la duración o las rondas de un
juego a los ⚙️ Ajustes: calcúlalo dentro de `create()`, p. ej. `const DURATION = scaled(DURATION_BASE, 10)`.
Los juegos de «mira la tele y pulsa el botón correcto» (jersey, gorros, luces) comparten el flujo de rondas de
`js/games/quick.js`: el juego solo define cómo es cada ronda y cómo se dibuja.
Para los decorados de invierno usa `js/games/art.js`: cielo (`sky`), montañas, abetos nevados (`pine`), suelo de nieve,
`winterScene` (todo junto) y un muñeco de nieve completo (`drawSnowman`) que puede sujetar algo con la mano.
Para pantalla dividida usa `js/games/split.js`: `splitRects(n, w, h)` da los recuadros según los jugadores, `inPanel()`
dibuja dentro de uno recortado y `panelFrame()` le pone el borde y el nombre.
Para los juegos de pista vista desde arriba, `arenaBackdrop(g, w, h, rect, mood)` pinta el paisaje alrededor de la pista
(cielo, montañas y abetos; o con `{ indoor: true }` un salón con guirnalda y suelo de madera).
Los textos de los juegos de hablar (preguntas, frases, regalos, mímicas, palabras prohibidas) están en `js/games/content.js`.

Para que se vea como el resto, dibuja a los jugadores con `drawBuddy()` (de `buddy.js`), usa `FX` para los efectos
y `sfx` (de `audio.js`) para los sonidos. Desde un juego puedes mandar a un móvil `{ t: 'vibrate', ms }` o `{ t: 'screen', screen: 'msg', text, sub }`.

## Limitaciones conocidas

- Depende del servidor público de PeerJS (`0.peerjs.com`) para emparejar. Si un día falla, se puede montar uno propio
  (`peerjs-server`) o cambiar a Firebase/Supabase Realtime.
- En redes muy cerradas (algunas 4G o redes de empresa), WebRTC puede necesitar un servidor TURN. En casa, con todos en
  la misma wifi, no hace falta.
- En *Reflejos* el tiempo se mide en la tele, así que incluye la latencia de la red (unos pocos ms en wifi).
