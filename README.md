# 🎮 PartyPad

Minijuegos para jugar en grupo: la **tele (o el ordenador) es la consola** y cada **móvil es un mando**.
Abres la página en la pantalla grande, cada uno escanea el QR y a jugar. Sin apps, sin cuentas y sin servidor propio.

## Cómo funciona

- **100 % estático**: HTML, CSS y JS sin build. Se sirve tal cual desde GitHub Pages.
- **Tiempo real por WebRTC** con [PeerJS](https://peerjs.com/): la tele abre una sala (un peer con id `partypad-v1-ABCD`)
  y los móviles se conectan **directamente** a ella. El servidor público gratuito de PeerJS solo se usa para el primer contacto.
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
  (~10 KB) y la manda a la tele por la misma conexión WebRTC: no pasa por ningún servidor ni se guarda en ningún sitio
  (solo en el propio móvil, para no tener que elegirla otra vez).
- **Edición Navidad** 🎄: nieve, gorros de Papá Noel, luces, cascabeles y Jingle Bells al ganar. Se activa sola del
  1 de diciembre al 7 de enero; se fuerza con `?navidad=1` o se quita con `?navidad=0`.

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
Pantallas de móvil disponibles para `screenFor` y `api.sendTo`: `msg`, `tap`, `stick`, `draw`, `guess`, `card`
(carta secreta con botón opcional) y `vote`; y mensajes `toast` y `vibrate`.

Para que se vea como el resto, dibuja a los jugadores con `drawBuddy()` (de `buddy.js`), usa `FX` para los efectos
y `sfx` (de `audio.js`) para los sonidos. Desde un juego puedes mandar a un móvil `{ t: 'vibrate', ms }` o `{ t: 'screen', screen: 'msg', text, sub }`.

## Limitaciones conocidas

- Depende del servidor público de PeerJS (`0.peerjs.com`) para emparejar. Si un día falla, se puede montar uno propio
  (`peerjs-server`) o cambiar a Firebase/Supabase Realtime.
- En redes muy cerradas (algunas 4G o redes de empresa), WebRTC puede necesitar un servidor TURN. En casa, con todos en
  la misma wifi, no hace falta.
- En *Reflejos* el tiempo se mide en la tele, así que incluye la latencia de la red (unos pocos ms en wifi).
