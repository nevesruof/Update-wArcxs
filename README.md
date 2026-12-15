# Take

Página personal de una sola pantalla con escena WebGL (three.js) controlada por el scroll.

## Estructura
- `index.html`: HTML, CSS y JS de la página (generado; no editar a mano).
- `assets/stage.js`: la escena 3D (sala de paneles, logo cromado, pantallas curvas de cristal, mundo claro, anillos).
- `assets/mark.bin`: malla 3D del logo (estrella + órbita) generada desde el vector; `assets/mark-lines.json`: sus curvas de nivel para el mundo claro.
- `assets/mark.svg`, `mark-*.png`: el logo para favicon e iconos.
- `assets/room.js`: la habitación con el Porsche y el escritorio (se carga sola cuando el visitante se acerca al final).
- `assets/portal.js`: el espacio dentro del monitor, donde están las redes. Se ve a través de la pantalla (portal) y la cámara entra en él sin corte.
- `assets/car.glb`: Porsche 992 GT3 R de vecarz (Sketchfab), licencia CC BY-NC-SA 4.0, optimizado (54.5 MB → 4.8 MB, 489k → 226k triángulos, texturas WebP 1K, compresión meshopt) y con pintura plateada en lugar de la decoración de carrera. Solo para uso no comercial y con crédito visible (ya está en la sección). La versión modificada queda bajo la misma licencia.
- `assets/skell/1.jpg … 3.jpg`: imágenes de Skell Client. Son provisionales: reemplázalas por capturas reales (16:9, ~1600×900). Puedes poner más de 3 en `profile.project.visuals`: la composición se recalcula sola.
- `api/image.js`: proxy de imágenes (Spotify, IGDB, Steam, Discord, Roblox) para poder usarlas como texturas. Necesario en producción.
- `api/presence.js`, `api/activity.js`, `api/game-info.js`, `api/playback.js`: datos en vivo de Discord, juegos y música.

## Secciones (en orden de scroll)
1. Intro: líneas de construcción del logo + frase, elección de sonido.
2. KV: sala oscura con pulsos de luz, logo cromado (se arrastra con el mouse), wordmark y presencia de Discord.
3. Skell Client: SKELL en las paredes y el emblema de vidrio; luego las capturas como una constelación en profundidad que recorres hacia adelante. En desktop cada captura vive en su propio cuadrante (el texto ocupa el de abajo a la izquierda); en vertical forman una columna que sube. Avanzar hacia adelante solo puede alejar las cosas del centro, así que ninguna choca con otra ni con el texto en todo el recorrido. Al pulsar una captura, la constelación gira y la trae al frente para verla de cerca (← → para la anterior/siguiente, Esc, "back to the page" o seguir haciendo scroll para volver). Al final las capturas salen del encuadre y entra Playing.
4. Playing: intro "PLAYING" y los juegos en pantallas curvas de cristal que se van hacia el fondo; la sala toma el color de cada juego.
5. Break / Build: mundo claro; el logo como curvas de nivel que se separan en capas y se vuelven a juntar.
6. Anillos de transición al mundo oscuro.
7. Listening: la sala entera se vuelve una pared LED con la portada; título, artista y letra en vivo cuando aplica. Tocar el título reproduce un preview.
8. Garage (`#garage`): la habitación mitad blanca y mitad negra, separadas por una línea irregular que recorre suelo, pared del fondo y techo. La cámara recorre el coche (frente 3/4, rueda y faro, perfil, alerón, vista alta trasera) y termina frente al escritorio. Mientras el coche está en escena, el lado blanco baja su luz y vuelve a su nivel al llegar al escritorio. La plataforma está incrustada en el suelo reflectante para que el coche conserve su reflejo y su sombra de contacto. La forma de la línea sale de la cuadrícula `GRID` al inicio de `room.js`.
9. Contact (`#contact`, la última sección): la terminal escribe `cd ./links`, las líneas se desprenden de la pantalla hacia el fondo, la cámara se acerca hasta ver los subpíxeles, atraviesa el cristal y vuela hasta la lista. Cada fila es un enlace real (HTML encima del 3D): hover, foco con teclado y clic. Discord muestra tu estado en vivo del bot y Spotify lo que suena (o lo último de stats.fm). Con movimiento reducido no hay vuelo: fundido a negro y aparece la lista. Sin WebGL se muestra la lista simple.

## Scroll
Todo sale de una sola posición de scroll: cada sección tiene una altura fija (en pantallas) y la escena se calcula a partir de la sección actual y su avance. Funciona igual hacia abajo y hacia arriba. En escritorio usa Lenis; en celular, scroll nativo.

## Rendimiento
DPR limitado (2 en celular, 1.75 en escritorio), sin MSAA en celular, sin bloom en render por software. La escena se pausa con la pestaña oculta. Con "reducir movimiento" no hay pulsos ni intro animada. Sin WebGL se muestra la marca y las imágenes como HTML.

## Sonido
Además de la música (lo que suena en Spotify, sincronizado), hay efectos sintetizados con Web Audio, sin archivos: el emblema al entrar, las lámparas del garage, el comando que se escribe solo, el monitor que se abre y el paso por su vidrio, una captura de Skell que se acerca o regresa, y un tick muy leve al pasar por los links. Solo suenan si el visitante eligió "sound on"; el botón de la barra y la tecla M silencian todo.

## Portadas de música
La pared LED muestra la portada a pantalla completa (la misma composición de la v9), con la canción que suena ahora (Discord) primero y las últimas de stats.fm después. stats.fm mezcla carátulas de Spotify (i.scdn.co) y Apple Music (is*-ssl.mzstatic.com); las dos pasan por `api/image.js`. Si una canción no tiene portada, se dibuja una funda tipográfica con su título.

## Garage
El archivo del carro y el código del garage se descargan durante la intro; el cuarto se arma al terminarla y luego se prepara en segundo plano (reflejos del cuarto encendido, shaders, texturas y un frame fuera de pantalla), así que entrar no congela la página. Si alguien llega antes de que el carro esté, las luces esperan y lo revelan al estar listo.
El decodificador meshopt corre en el hilo principal: la versión minificada de esm.sh rompe sus propios workers.
