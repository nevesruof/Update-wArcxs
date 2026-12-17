# Take

Portfolio con una escena WebGL controlada por scroll. Para abrir la versión 13 en local, usa Node.js 20 o posterior, ejecuta `npm run dev` y entra en `http://localhost:3000`. La prueba del service worker se activa en `http://localhost:3000/?sw`.

El ZIP ya incluye los módulos del navegador. Las funciones de Vercel mantienen la configuración de la v12. Conserva las variables de entorno del despliegue actual y mantén los secretos fuera del proyecto.

## Estructura
- `index.html`: HTML, CSS y JS de la página que se sirve al navegador. El paquete v12 no incluía el generador de este archivo. Si vuelves a generarlo, conserva las precargas, las referencias a los módulos locales y los cambios de `tickFlow`.
- `assets/stage.js`: la escena 3D (sala de paneles, logo cromado, pantallas curvas de cristal, mundo claro, anillos).
- `assets/mark.bin`: malla 3D del logo (estrella + órbita) generada desde el vector; `assets/mark-lines.json`: sus curvas de nivel para el mundo claro.
- `assets/mark.svg`, `mark-*.png`: el logo para favicon e iconos.
- `assets/room.js`: la habitación con el Porsche y el escritorio.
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
El archivo del carro y el código del garaje se descargan durante la intro. Al terminarla, el sitio prepara los reflejos, las texturas y los shaders en segundo plano. Si alguien llega antes de que el carro esté, las luces esperan y lo revelan al estar listo.
La geometría se decodifica con Meshopt en `assets/mesh-worker.js`. Si el navegador bloquea el worker, se utiliza el mismo decodificador en el hilo principal. La descarga del modelo comienza a los 1.5 segundos de entrar o antes si se solicita una sección posterior.

## Mantenimiento de la v13

- El logo conserva sus reflejos mientras el entorno esté quieto. El garaje reutiliza el reflejo del suelo durante el pase de transmisión del cristal. La vista 3D solo se reutiliza con luz estable y sin cambios visibles para las cámaras. La lente y el grano continúan en cada fotograma.
- Los mundos claro y del garaje comparten un búfer porque nunca se mezclan entre sí. Si se introduce una transición directa entre ellos, deberán volver a separarse.
- Al sustituir `assets/car.glb`, actualiza el valor de `v` en `take-car` en el HTML. Se usan los primeros ocho caracteres del SHA-256. Para publicar cambios de módulos, actualiza sus versiones en los imports, las precargas y `sw.js`. Cambia también `VERSION` en el service worker.
- `assets/vendor/` contiene Three.js r170, su decodificador Meshopt y Lenis 1.1.13 con las licencias. Solo si quieres regenerarlos, ejecuta desde la raíz los comandos siguientes. El script incluye las clases de Three.js que usan los tres módulos de la escena.

```sh
npm install --no-save --package-lock=false three@0.170.0 lenis@1.1.13 esbuild@0.25.4
node scripts/vendor.mjs
```

## Comprobaciones de la v13

Las mediciones comparan la v12 recibida con la v13 en Chromium 138 con SwiftShader. Se activó la configuración de escritorio con MSAA y bloom para la vista horizontal. En la vista móvil se usó la ruta táctil con renderizado por software. Ambas pruebas usaron DPR 1. Las llamadas de dibujo se midieron con los contadores de Three.js acumulados para todos los pases del fotograma.

| Escena medida | v12 | v13 | Reducción de llamadas |
| --- | ---: | ---: | ---: |
| Inicio en reposo, 16 fotogramas de escritorio entre pulsos | 520 | 304 | 41.5 % |
| Skell con una captura en foco, escritorio | 38 | 29 | 23.7 % |
| Juegos al 46 % del recorrido, escritorio | 72 | 48 | 33.3 % |
| Garaje al 58 %, primer fotograma de escritorio | 1,103 | 742 | 32.7 % |
| Garaje al 58 %, primer fotograma móvil | 338 | 338 | 0 % |
| Garaje al 58 %, cámara móvil quieta en el siguiente fotograma | 338 | 3 | 99.1 % |

Los recuentos describen esas vistas concretas. El ahorro depende del encuadre, la iluminación, el movimiento y los objetos visibles en los reflejos. Para medir FPS, latencia y consumo en un dispositivo físico hace falta probarlo en ese dispositivo.

### Fidelidad visual

Se compararon los píxeles del canvas WebGL con la misma posición de cámara, tiempo de animación, semilla de partículas y respuestas reales capturadas de las API de presencia, actividad, información de juegos y Stats.fm. El ZIP no incluye esas respuestas. Las pruebas cubrieron la entrada, Skell, juegos, mundo claro, anillos, música, garaje y paso al interior del monitor en ambos sentidos.

| Vista | Pares de imágenes | Píxeles diferentes acumulados | Máximo en una imagen |
| --- | ---: | ---: | ---: |
| Escritorio · 896 × 504 | 48 | 219 de 21,676,032 | 40 |
| Móvil · 390 × 844 | 48 | 202 de 15,799,680 | 151 |

Se encontraron diferencias puntuales, sobre todo en el coche y en el reloj. Repetir la prueba de la v12 también produjo diferencias entre ejecuciones. En una prueba adicional, al repetir cuatro vistas móviles estáticas con y sin reutilizar el fotograma del garaje, los píxeles coincidieron exactamente.

### Comprobaciones funcionales

- Se abrió el menú y se navegó por Skell con teclado. Se recorrieron las escenas hacia adelante y atrás y se verificó la colocación de los siete enlaces finales. En la prueba móvil se comprobó también el giro a horizontal y el modo de movimiento reducido.
- Se observaron 430 bloques decodificados por el worker y se comprobó su cierre. En una segunda prueba se bloqueó el worker y se verificó la carga del vehículo por la ruta alternativa.
- Se alternaron doce veces los datos de portadas y juegos. Tras cargar las texturas necesarias, el número de recursos gráficos se estabilizó.
- Se comprobó que el service worker recupera el modelo completo de la caché sin conexión. El resto de la experiencia sigue dependiendo de servicios externos.
- Se verificó que la malla del logo, el archivo del vehículo, las imágenes y todos los archivos de `api/` y `lib/` coinciden byte por byte con los de la v12.
