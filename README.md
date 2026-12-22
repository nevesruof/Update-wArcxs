# Take

Portfolio en una sola página con una escena WebGL controlada por scroll. Para abrirlo en local: Node.js 20 o posterior, `npm run dev` y `http://localhost:3000`. El service worker solo se activa en `http://localhost:3000/?sw`. Las variables de entorno siguen en Vercel; no hay secretos en el proyecto.

## La idea
Cada sala se abre desde un objeto de la anterior.

| Sala | Qué hay | Por dónde se sale |
| --- | --- | --- |
| `kv` | El emblema de cromo flota sobre un espejo de agua; al entrar cae, y la onda cruza el suelo, trepa la pared de 1.748 paneles y enciende TAKE. Tocar el agua o la pared lanza otra onda | Los paneles se desprenden en el mismo orden en que pasó la onda |
| `skell` | Los paneles encendidos de TAKE aterrizan como los cubos encendidos de SKELL; río de lava, un eclipse cuadrado con el emblema delante y las tres capturas, que se dan la vuelta por piezas | La cámara entra en la última captura |
| `games` | Esa captura era un cristal curvo en una carretera a oscuras; cada juego proyecta su imagen hacia atrás y lleva su nombre pintado en el suelo | El último cristal gira hasta quedar de canto: es una puerta entreabierta |
| `objects` | Galería blanca con cinco objetos: PS2, disco duro abierto, volante del 911, Huracán y 911. Se giran arrastrando | El 911 a escala 1:18 se queda a oscuras |
| `garage` | El mismo 911 a tamaño real: contorno, faros, túnel, despiece y salida entre pórticos de hormigón | El coche se va y la estela de su luz trasera, vista de canto, es la línea por la que entra la música |
| `listening` | Las portadas a pantalla completa | La portada es la funda de un disco sobre un escritorio |
| `desk` | Escritorio con now, uses, foto y estado de Discord, capturas, carta, el pin del emblema y un mando; los papeles se arrastran. En las tres pantallas, el 911 en blanco | La cámara se sienta frente al monitor |
| `links` | El interior del monitor, con los enlaces | |

## Archivos
- `index.html`: HTML, CSS, datos en vivo (Discord, Stats.fm, juegos, letras, reproductor), sonido y scroll. `profile` tiene los textos; `captionRange` y `data-h` controlan cuándo aparece cada texto y cuánto mide cada sección.
- `assets/stage.js`: el director. Decide qué sala se ve en cada punto del scroll, mezcla dos cuando hay transición (`plan`) y aplica bloom, lente y color.
- `assets/hall.js`, `skell.js`, `games.js`, `objects.js`, `garage.js`, `desk.js`: una sala por archivo. Todas devuelven `scene`, `camera`, `post`, `update(sección, p, t, dt, puntero)` y `resize`.
- `assets/porsche.js`: carga del 911 y el encuadre que comparten la galería y el garage.
- `assets/portal.js`: el espacio dentro del monitor.
- `assets/triptych/`: los tres encuadres del 911 en una sola imagen, repetida con cada luz por separado (principal, contra y faros). La mezcla se hace en vivo en `desk.js`.
- `assets/pin-shadow.webp`, `pad-shadow.webp`: sombra de contacto del pin y del mando, calculada con la lámpara en su sitio.
- `assets/kit.js`: piezas comunes (rutas de cámara, suelo espejo, texturas de texto, carga de modelos).
- `assets/vendor/`: three.js r170, meshopt y Lenis. Si una sala usa una clase nueva de three.js hay que regenerarlo:

```sh
npm install --no-save --package-lock=false three@0.170.0 lenis@1.1.13 esbuild@0.25.4
node scripts/vendor.mjs
```

- `api/` y `lib/`: funciones de Vercel. `api/image.js` es necesario para usar imágenes externas como texturas.

Al publicar cambios en los módulos, sube `?v=` en los imports, en `index.html` y en `sw.js`, y también `VERSION` en `sw.js`.

## Modelos
| Archivo | Obra | Autor | Licencia |
| --- | --- | --- | --- |
| `car.glb` | [Porsche 992 GT3 R](https://sketchfab.com/3d-models/porsche-992-gt3-r-wwwvecarzcom-e9ca2851f3e140dc85c3d50e6f746211) | vecarz | CC BY-NC-SA 4.0 |
| `models/huracan.glb` | [Lamborghini Huracán GT3 Squadra Corse SDC](https://sketchfab.com/3d-models/lamborghini-huracan-gt3-squadra-corse-sdc-648132e9899844c69b89afb1f1585353) | SDC | CC BY 4.0 |
| `models/ps2.glb` | [Sony PlayStation 2](https://sketchfab.com/3d-models/sony-playstation-2-b53f858aa1584229a7f906239fc158a2) | Ilgis (Dolgov) Fatykhov | CC BY 4.0 |
| `models/pad.glb` | El mando y la memory card de la misma PS2 | Ilgis (Dolgov) Fatykhov | CC BY 4.0 |
| `models/hdd.glb` | Disco duro de 3,5 pulgadas, abierto | Hecho para esta página | |

Todos están reducidos y comprimidos con meshopt y WebP. Al Porsche se le quitó la decoración. No permite uso comercial, y todo lo que sale de él (el coche modificado, el volante de la galería y los renders de `triptych/`) mantiene la misma licencia. Los créditos visibles están en cada sala y en la última pantalla.

## Rendimiento y accesibilidad
- Cada sala y cada modelo se descargan cuando la anterior está en pantalla, y sus shaders se compilan antes de verse.
- La resolución se limita por número de píxeles y baja sola si el equipo pierde cuadros de forma sostenida.
- Con movimiento reducido no hay intro animada, túnel en marcha ni vuelo al interior del monitor.
- Sin WebGL la página muestra los mismos textos, imágenes y enlaces en HTML.
