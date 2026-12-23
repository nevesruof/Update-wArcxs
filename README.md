# Take

Portfolio en una sola página con una escena WebGL controlada por scroll. Para abrirlo en local: Node.js 20 o posterior, `npm run dev` y `http://localhost:3000`. El service worker solo se activa en `http://localhost:3000/?sw`. Las variables de entorno siguen en Vercel; no hay secretos en el proyecto.

## La idea
Cada sala se abre desde un objeto de la anterior.

| Sala | Qué hay | Por dónde se sale |
| --- | --- | --- |
| `kv` | El emblema de cromo flota sobre un espejo de agua; al entrar cae, y la onda cruza el suelo, trepa la pared y la enciende. Detrás salen del agua la T, la K y la E, cortadas del mismo metal: el emblema es la A. Tocar el agua o la pared lanza otra onda | Las letras vuelven al agua y el emblema cae otra vez |
| `skell` | La misma pared da la vuelta por piezas y se convierte en el mundo de cada captura, con SKELL en el cielo detrás de los árboles y el emblema saliendo del agua: cromo oscuro en la primera, vidrio en la segunda. Las capturas se pueden abrir enteras | El emblema se estrella contra la pared y queda hundido en ella, hecho de los mismos bloques |
| `games` | Los bloques de esa pared vuelan por delante, se dan la vuelta y forman la pantalla del primer juego, en una carretera a oscuras. Cada juego proyecta su imagen hacia atrás y lleva su nombre pintado en el suelo | El último cristal gira hasta quedar de canto: es una puerta entreabierta |
| `objects` | Galería blanca: la PS2 y el disco duro abierto. Se giran arrastrando y cada uno responde al tocarlo | Se apaga la galería sobre el plato del disco |
| `evidence` | El mismo disco, ahora sobre el escritorio y bajo la lámpara. El brazo va a tres pistas y de cada una se levanta lo que guarda: prefetch, journal e historial USB, con el rastro de la propia visita. Se gira con el dedo; una línea del journal se borra manteniéndola, y borrarla deja otra | La cámara entra por el agujero del plato |
| `shelf` | La otra mitad de la galería: volante del 911, Huracán y 911 | El 911 a escala 1:18 se queda a oscuras |
| `garage` | El mismo 911 a tamaño real: contorno, faros, túnel, despiece y salida entre pórticos de hormigón. Desarmado, cada pieza se toca: dice su nombre, se mueve como lo que es y da su nota | El coche se va y la estela de su luz trasera, vista de canto, es la línea por la que entra la música |
| `listening` | La funda del disco, tan alta como la pantalla, de pie sobre el agua de `kv`; la pared toma el color de la portada y el disco asoma por arriba, girando si suena algo. Al terminar cada canción la funda cae al agua y detrás está la siguiente | La última funda es la que está sobre el escritorio |
| `desk` | Escritorio con lo de Take: un plano del 911, la hoja donde salió el emblema de Skell, el disquete de ForgeLauncher, una etiqueta de evidencia por los screenshares y un listado impreso con el código de esta página; además uses, foto y estado de Discord, capturas, carta, vinilo y cuaderno. Los papeles se arrastran y se apilan. Un asistente con la hora de la ciudad y la canción, y un tablero de paletas que va pasando la canción, el juego y lo que hay en construcción. En las tres pantallas, el 911 en blanco. La lámpara está encendida si Take está conectado en Discord, y por la ventana entra la luz que hay a esa hora en la Ciudad de México | La cámara se sienta frente al monitor, que está bloqueado |
| `links` | Inicio de sesión: la hora detrás del coche, la foto de Discord, una contraseña que se escribe sola (solo existe su largo) mientras bajan las teclas del teclado, y el emblema recortado en el vidrio como puerta. Dentro hay una terminal flotando, y de ella salen volando los enlaces hasta quedar uno debajo de otro | La cámara vuelve a salir por el emblema |
| `end` | El vidrio se cierra, se apagan las pantallas y la lámpara, y el emblema sale del monitor, gira y cae al suelo como una moneda: rebota, baila sobre el canto y se queda quieto. La luz cruza la piedra y aparece «That’s All.», incrustado en el suelo a su lado | De vuelta al principio |

## Archivos
- `index.html`: HTML, CSS, datos en vivo (Discord, Stats.fm, juegos, letras, reproductor), sonido y scroll. `profile` tiene los textos; `captionRange` y `data-h` controlan cuándo aparece cada texto y cuánto mide cada sección. `standAt` es el punto de cada sala al que lleva el menú.
- `assets/stage.js`: el director. Decide qué sala se ve en cada punto del scroll, mezcla dos cuando hay transición (`plan`) y aplica bloom, lente y color. Una sala no se dibuja hasta que su material está en la gráfica (`prepare`). `peek` pone otra sala en el cuadro del menú sin mover la página.
- `assets/hall.js`, `skell.js`, `games.js`, `objects.js`, `evidence.js`, `garage.js`, `desk.js`, `last.js`: una sala por archivo (`shelf` sale de `objects.js` y `end`, de `desk.js` y `last.js`). Todas devuelven `scene`, `camera`, `post`, `update(sección, p, t, dt, puntero)` y `resize`. Si algo puede quedar encendido o a medio gesto, la sala devuelve también `leave`, y `stage.js` la llama al salir.
- `assets/fall.bin`: la caída del emblema, 60 posiciones por segundo. Sale de una simulación de cuerpo rígido (`scripts/coin.c`, con el contorno real en `coin.txt`), y la sombra, el reflejo y el sonido usan esa misma trayectoria.
- `assets/cut.js`: convierte los trazos de `index.html` (emblema y letras) en las piezas de cromo. El encabezado y el 3D salen del mismo dibujo.
- `assets/things.js`: los objetos del escritorio, el asistente y el tablero. `LEFT` dice dónde está cada cosa, en ancho y en vertical.
- `assets/blocks.js`: la pared de bloques. Es la misma malla al final de Skell y al principio de los juegos, por eso el corte no se nota.
- `assets/music.js`: la funda, el disco y las caídas al agua. Los tamaños se miden igual que en `index.html`.
- `assets/winter.js`, `assets/winter/`: el gorro y la nieve. Ver «Edición de invierno».
- `assets/sound/`: los sonidos, en tres archivos. Ver «Sonido».
- `assets/letter/paper.webp`: el papel de la carta, con los dobleces, el borde rasgado y el emblema en seco.
- `assets/skell.bin`: el volumen del emblema de Skell. `assets/skell/world-*.webp` son las dos capturas sin el emblema, ampliadas, y `depth-*.webp` su profundidad y su cielo.
- `assets/porsche.js`: carga del 911 y el encuadre que comparten la galería y el garage.
- `assets/lock.js`: la pantalla de bloqueo, entera en el shader del monitor. `AT` marca en qué punto del scroll pasa cada cosa; la cámara (`desk.js`) y el interior (`portal.js`) leen las mismas marcas.
- `assets/portal.js`: el espacio dentro del monitor: la terminal, la lista de enlaces y las partículas.
- `assets/triptych/`: los tres encuadres del 911 en una sola imagen, repetida con cada luz por separado (principal, contra y faros). `shape.webp` es la silueta del coche, para que la hora quede detrás. La mezcla se hace en vivo.
- `assets/pin-shadow.webp`, `pad-shadow.webp`, `stains.webp`: sombras de contacto de los objetos del escritorio, calculadas aparte.
- `assets/sketch.webp`, `strip.webp`: la hoja del cuaderno y la tira de fotos del 911.
- `assets/desk/`: el plano (trazado desde el mismo modelo del garage), la hoja de Skell, las dos etiquetas y la foto de la pared de bloques. La letra a mano es Nanum Pen Script (OFL).
- `assets/fonts/`: Archivo y Martian Mono (licencia OFL) con el ancho ya fijado. Safari ignora el ancho de una fuente variable en un canvas, y así las hojas salen iguales en todos los navegadores. La carta usa Mrs Saint Delafield e IM Fell DW Pica, y la lista de enlaces, Michroma (OFL las tres).
- `assets/kit.js`: piezas comunes (rutas de cámara, suelo espejo, texturas de texto, carga de modelos) y la cola de trabajo pesado: `share` pide turno y `spend` reparte unos megas por cuadro. `weld` junta las piezas quietas que comparten material.
- `assets/mesh-worker.js`: descomprime los modelos fuera del hilo principal. Hay uno solo para todos.
- `assets/vendor/`: three.js r170, meshopt y Lenis. Si una sala usa una clase nueva de three.js hay que regenerarlo:

```sh
npm install --no-save --package-lock=false three@0.170.0 lenis@1.1.13 esbuild@0.25.4
node scripts/vendor.mjs
```

- `api/` y `lib/`: funciones de Vercel. `api/image.js` es necesario para usar imágenes externas como texturas.

## Lo que se toca
- Galería (`steps` y `taps` en `objects.js`): la PS2 abre la bandeja, con un disco de Take dentro; en el disco duro el brazo va a donde se toca; el volante enciende sus botones y después cada uno se puede pulsar; el Huracán derrapa por la pared, deja la goma marcada y vuelve a su sitio (`DRIFT` son los puntos de la ruta: segundo, x, y, giro); el 911 se vuelve hacia quien lo toca y enciende sus faros, con la luz calculada desde donde están las lentes (`LENS`, en `porsche.js`). La primera vez que un objeto queda en pantalla hace un amago de su gesto, y esa es toda la instrucción.
- 911 desarmado (`NAMES` y `swing` en `garage.js`): nombre, sonido, altura y movimiento de cada pieza.
- Rastro (`trail` en `index.html`): salas abiertas, gestos y entradas usadas, con su hora. Vive en `localStorage`, no se envía a ningún sitio y no guarda nada más. `trail.note("…")` escribe una línea.

## Presencia y hora
El estado llega con los mismos datos de Discord que ya usa la portada; no hay peticiones nuevas. Conectado o en no molestar, lámpara encendida; ausente, a media luz; desconectado, apagada. Si no hay dato queda tenue y no se afirma nada. La luz de la ventana sale de la altura del sol, que `sunHeight` (en `desk.js`) calcula con la hora y las coordenadas de la ciudad, y se revisa una vez por minuto.

## Edición de invierno
Del 1 de diciembre al 6 de enero, con la fecha de Ciudad de México (`takeSeason` en `index.html`), la T lleva un gorro, nieva en `kv` y el tablero cuenta los días que faltan. Al bajar, el gorro se despega de la T grande y vuela hasta el logo del encabezado; al subir hace el camino de vuelta. Fuera de esas fechas no se descarga nada de esto. La tela es una simulación hecha para esta página.

## Sonido
Todo es sintético y sale de la misma caja: senos limpios con un poco de FM y una sola sala. Las notas son siempre re, fa, sol, la y do (`tune`, en `kit.js`), así nada choca aunque suene junto. Cada sonido se dibujó con la curva de lo que acompaña, y lo que se mueve con el scroll suena mientras se mueve y se calla cuando se para.

| Cuándo | Qué |
| --- | --- |
| Entrada | Baja con el emblema, golpea cuando toca el agua, las losas suenan conforme las cruza la onda y T, K y E suben con su nota |
| Muros que giran o se deshacen | Un tic por losa, tantos como avance el scroll, más agudos hacia el final |
| Cambios de sala que se abren (línea, ranura, cañón del disco) y la entrada al monitor | `glide`, un tono que sigue la abertura: su velocidad es el volumen y su posición, la altura |
| Pantallas de los juegos | Se encienden con dos notas, cada una en la suya |
| 911 | Los faros arrancan, cada luz del túnel pasa una vez, cada pieza avisa al soltarse y al llegar, cada arco del fondo tiene su nota y el coche sale con `motor`, que sigue su velocidad |
| Piezas del 911 | Una por gesto: la rueda se frena a tics, el disco se enfría, la puerta sube y baja, el alerón vibra, el volante se mece |
| Objetos y disco duro | La bandeja dura lo que tarda en abrirse, el brazo busca y el plato acelera, el Huracán sigue su ruta (`DRIFT`), los anillos suben en 1.15 s y borrar una línea sube hasta que se borra |
| Escritorio, contraseña, carta y menú | Tics de tecla, dos toques cortos al tomar y dejar un papel, y los nombres del menú, uno por uno |
| Final | Un golpe por cada contacto de la moneda y un acorde por palabra |

`SOUNDS`, en `index.html`, dice dónde empieza cada sonido dentro de su archivo, cada cuánto puede repetirse (`rest`), cuánto varía y si se corta al cambiar de sala (`here`). `play` lanza uno, `follow` sostiene un tono mientras algo se mueve y `scatter` reparte losas. La galería blanca solo suena si se toca algo. Con una canción puesta se callan las notas largas y lo demás baja a la mitad. Quien entra sin sonido no descarga ni `rest.mp3` ni `touch.mp3`, y este último espera a que falte poco para la galería.

Los sonidos están hechos para esta página, no hay grabaciones de nadie.

## El bot
La presencia, los juegos y las horas vienen de un bot propio. La página nunca le habla directo: `api/presence.js` y `api/activity.js` leen su `/api/presence` y su `/api/history`, y la caché de Vercel responde a los demás visitantes. Qué es un juego, qué es ruido y cuántas horas van lo decide el bot; aquí solo se busca la imagen.

Si el bot no responde, las rutas contestan `success: false`, la página deja de decir que estás en línea y vuelve a preguntar cada minuto. Las canciones siguen llegando de Stats.fm.

| Variable | Para qué |
| --- | --- |
| `ACTIVITY_BOT_URL` | Dirección del bot, si cambia de hosting |
| `ACTIVITY_BOT_TOKEN` | La misma clave que `API_TOKEN` en el bot |
| `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` | Portadas de los juegos. Solo existen en producción: en una vista previa se usan PlayStation, Steam o Discord |
| `YOUTUBE_API_KEY` | Reproductor. Sin ella se lee la página de resultados de YouTube |
| `YOUTUBE_SCRAPE_FALLBACK` | Con `off` no se lee esa página |

Al publicar cambios en los módulos, sube `?v=` en los imports, en `index.html` y en `sw.js`, y también `VERSION` en `sw.js`.

## Portadas de los juegos
`api/game-art.js` devuelve dos imágenes por juego: `cover`, la portada vertical, para el teléfono, y `wide`, el arte oficial horizontal, para pantallas anchas. La página elige según la forma de la ventana y cambia al girar el teléfono.

- `lib/igdb.js` habla con IGDB: guarda el token, lo renueva si caduca y reintenta una vez si se pasa del límite.
- `lib/game-art.js` decide qué juego es. El nombre tiene que ser el mismo, sin contar signos, acentos, mayúsculas ni la edición; quedan fuera mods, DLC y paquetes. Si varios se llaman igual, gana el más nuevo entre los conocidos. Un parecido no cuenta: es mejor no tener portada que mostrar la de otro juego.
- `wide` busca en IGDB arte oficial con logo, luego sin logo, luego ilustraciones; si no hay, la portada horizontal de Steam sin promociones, y solo al final una captura del juego. En Roblox son el ícono y la miniatura de la experiencia.
- Si IGDB no tiene el juego: Steam, la imagen de la tienda de PlayStation que trae el bot o el ícono de la aplicación en Discord. Si no hay nada, la página dibuja una portada con el título.
- Todos los juegos de una visita salen en dos consultas. El resultado se guarda un día en Vercel y un mes más mientras se renueva; las imágenes, un año. Si IGDB falla, solo 30 segundos, y la página vuelve a preguntar.

## Modelos
| Archivo | Obra | Autor | Licencia |
| --- | --- | --- | --- |
| `car.glb` | [Porsche 992 GT3 R](https://sketchfab.com/3d-models/porsche-992-gt3-r-wwwvecarzcom-e9ca2851f3e140dc85c3d50e6f746211) | vecarz | CC BY-NC-SA 4.0 |
| `models/huracan.glb` | [Lamborghini Huracán GT3 Squadra Corse SDC](https://sketchfab.com/3d-models/lamborghini-huracan-gt3-squadra-corse-sdc-648132e9899844c69b89afb1f1585353) | SDC | CC BY 4.0 |
| `models/ps2.glb` | [Sony PlayStation 2](https://sketchfab.com/3d-models/sony-playstation-2-b53f858aa1584229a7f906239fc158a2) | Ilgis (Dolgov) Fatykhov | CC BY 4.0 |
| `models/pad.glb` | El mando y la memory card de la misma PS2 | Ilgis (Dolgov) Fatykhov | CC BY 4.0 |
| `models/hdd.glb` | Disco duro de 3,5 pulgadas, abierto | Hecho para esta página | |
| `models/things.glb` | Asistente, taza, cuaderno, lápiz, destornillador, tornillos, llaves y memoria USB | Hechos para esta página | |

Todos están reducidos y comprimidos con meshopt y WebP. Al Porsche se le quitó la decoración. No permite uso comercial, y todo lo que sale de él (el coche modificado, el volante de la galería, los renders de `triptych/`, el plano y la tira de fotos) mantiene la misma licencia. Los créditos visibles están en cada sala y en la última pantalla.

## Rendimiento y accesibilidad
- Cada sala y cada modelo se descargan cuando la anterior está en pantalla. `prepare` (en `stage.js`) sube sus texturas por partes, compila sus shaders y dibuja cada pieza una vez fuera de la vista, para que nada de eso pase a medio scroll.
- Hay un solo `requestAnimationFrame` para el scroll y el 3D. No queda ningún `setInterval`: el reloj, la letra y la música se citan solo para el momento en que algo cambia, y se paran con la pestaña oculta.
- La resolución se limita por número de píxeles y baja sola si el equipo pierde cuadros de forma sostenida.
- Con movimiento reducido no hay intro animada, túnel en marcha, vuelo de bloques ni entrada al monitor: esos pasos son cortes.
- Sin WebGL la página muestra los mismos textos, imágenes y enlaces en HTML.
