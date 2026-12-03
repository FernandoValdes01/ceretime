# Despliegue a producción en Kubero

Producción vive en Kubero UCT: la Web en `https://ceretime.inf.uct.cl` y la [instancia propia de Convex](convex-kubero.md). La despliega el job `Desplegar Production en Kubero` del workflow `CI` en cada push a `main`, solo después de que los cuatro checks (`Lint y formato`, `Validación Mobile`, `Validación Web` y `Verificación Backend`) pasan sobre ese mismo commit. Un push que llegue a `main` saltándose el ruleset tampoco se despliega sin validar. Las PR solo se validan: no hay entornos Preview.

## Orden del job

1. Comprueba que el commit siga siendo el `main` vigente. Si el run valida un commit anterior, por ejemplo al volver a ejecutar un run antiguo, omite los pasos siguientes y lo anota en el resumen.
2. `Desplegar funciones de Convex` ejecuta `bunx convex deploy` contra la instancia de Kubero: la URL sale de la variable `VITE_CONVEX_URL` y la clave del secret `CONVEX_SELF_HOSTED_ADMIN_KEY`. Cada push a `main` actualiza las funciones, el schema y los cron jobs de producción.
3. `Construir y publicar imagen Web` corre solo si Convex terminó bien, así la imagen nunca llama a funciones que el backend todavía no tiene. Construye `apps/web/Dockerfile` desde la raíz del repositorio y publica `ghcr.io/<owner>/ceretime:latest`.
4. `Reiniciar la Web en Kubero` pide a Kubero reiniciar la app `ceretime`, que descarga la imagen nueva. El job falla si Kubero responde algo distinto de `200`.

Los despliegues van de uno en uno: un push nuevo espera a que termine el anterior en lugar de cancelarlo a mitad, porque cortar uno podría dejar Convex actualizado sin la imagen Web que lo acompaña. Si llegan varios mientras uno corre, GitHub conserva solo el más reciente en espera y cancela los intermedios. Para volver a desplegar el `main` vigente, por ejemplo tras cambiar una variable, vuelve a ejecutar ese job desde el run de `CI` del último commit de `main`.

## Configuración del repositorio

- Secret `CONVEX_SELF_HOSTED_ADMIN_KEY`: clave administrativa de la instancia de Kubero. Sin ella, el despliegue falla antes de tocar Convex.
- Secret `KUBERO_TOKEN`: token de la API de Kubero con permiso para reiniciar la app `ceretime` del pipeline `ceretime`.
- Variables `VITE_CONVEX_URL` y `VITE_CONVEX_SITE_URL`: dominios de la API y de las acciones HTTP de esa instancia, sin barra final. `VITE_CONVEX_URL` es también el destino del despliegue de funciones. Son públicas y Vite las incrusta en el bundle; el build falla si faltan.
- Variable opcional `VITE_SITE_URL`: origen público donde se sirve la imagen. Debe ser `SITE_URL` o figurar en `BETTER_AUTH_TRUSTED_ORIGINS` del deployment para que el inicio de sesión vuelva a la Web.
- Variable opcional `VITE_DEMO_LOGIN`: ver [acceso de prueba](acceso-de-prueba.md).

Cambiar cualquiera de las variables `VITE_*` exige construir otra imagen.

`apps/web/vercel.json` solo apaga los despliegues automáticos del proyecto `ceretime-web` de Vercel, que sigue conectado al repositorio aunque ya no se usa. Sin ese archivo, Vercel desplegaría cada push. Se borra junto con el proyecto de Vercel, no antes.

## Imagen

`apps/web/Dockerfile` construye la SPA con Bun y la sirve con nginx sin privilegios en el puerto `8080`, configurable con la variable de entorno `PORT` al arrancar el contenedor. nginx entrega `index.html` para cualquier ruta que no sea un archivo y aplica las [cabeceras de seguridad](#cabeceras-de-seguridad), que se generan en el build desde `apps/web/security-headers.json` con `apps/web/docker/security-headers.ts`. Los assets con hash se cachean sin expirar; `index.html` y `push-sw.js` se revalidan en cada visita.

`apps/web/Dockerfile.dockerignore` limita el contexto a los manifiestos, `convex/`, `apps/web` y `docs/privacidad-aviso.md`, que la Web importa para mostrar el aviso de privacidad, y excluye los `.env*` para que un `apps/web/.env.local` no termine en el bundle.

## Cabeceras de seguridad

`apps/web/security-headers.json` es la única lista de cabeceras de la Web publicada. La imagen las genera para nginx y `vite.config.ts` las aplica en `dev` y `preview`; no se configuran en Kubero ni en el workflow.

| Cabecera                  | Valor                             | Efecto                                                                                                                  |
| ------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy` | Política descrita abajo           | Restringe scripts, estilos, fuentes, imágenes y conexiones; `frame-ancestors 'none'` impide incluir la Web en un marco. |
| `X-Content-Type-Options`  | `nosniff`                         | Evita que el navegador adivine un tipo MIME distinto del declarado.                                                     |
| `X-Frame-Options`         | `DENY`                            | Refuerza `frame-ancestors` en navegadores que no aplican esa directiva.                                                 |
| `Referrer-Policy`         | `strict-origin-when-cross-origin` | Comparte solo el origen, no rutas ni parámetros, con otros orígenes.                                                    |

La CSP permite scripts y estilos propios; `https://fonts.googleapis.com` para la hoja de Fira Sans de `index.html`, `https://fonts.gstatic.com` para sus fuentes y `'unsafe-inline'` solo en `style-src`, porque la interfaz usa atributos `style`. `connect-src` habilita la API de Convex por HTTPS y su sincronización por WebSocket; no se permite ningún otro origen externo.

### Orígenes de Convex

`security-headers.json` es un archivo estático y no interpola `VITE_CONVEX_URL` ni `VITE_CONVEX_SITE_URL`. Cada entorno usa un deployment distinto (desarrollo local y producción tienen subdominios propios), así que una lista de orígenes explícitos quedaría incompleta al cambiar de deployment o al probar un entorno nuevo. La política admite los dominios de Convex Cloud en `connect-src`: `https://*.convex.cloud`, `wss://*.convex.cloud` y `https://*.convex.site`. La instancia de producción en Kubero tiene dominios propios y figura de forma explícita: `https://ceretime-convex.inf.uct.cl`, `wss://ceretime-convex.inf.uct.cl` y `https://ceretime-convex-site.inf.uct.cl` (ver [Convex de producción en Kubero](convex-kubero.md)). El comodín no alcanza a otros servicios; agregar un origen externo exige editar la política de forma deliberada. Si más adelante se muestran archivos alojados en Convex Storage, hay que añadir `https://*.convex.cloud` a `img-src`; hoy no se usa.

### Comprobación local

`vite.config.ts` lee las cabeceras de `security-headers.json` y las aplica en `server.headers` y `preview.headers`; no existe una segunda lista. `dev` agrega solo dos concesiones para el servidor de Vite, que no existen en la Web publicada: `'unsafe-inline'` en `script-src` por el script inline de React Refresh y `ws://localhost:* ws://127.0.0.1:*` en `connect-src` por HMR. `preview` sirve el build real y aplica la política publicada sin concesiones, así que es la comprobación fiel antes de integrar.

```sh
bun run --cwd apps/web dev
curl -sI http://localhost:5173/
bun run --cwd apps/web build
bun run --cwd apps/web preview -- --port 5173
curl -sI http://localhost:5173/
```

Comprueba las cuatro cabeceras en ambas respuestas y, en el navegador, abre la consola: no debe haber violaciones de CSP. El botón institucional debe llegar a `accounts.google.com` y el Site URL de Convex debe resolver la sesión con el WebSocket abierto. Completar el acceso requiere una cuenta autorizada. Detén el servidor de `dev` antes de usar `preview` en el mismo puerto; si el backend solo confía en `http://localhost:5173`, usa ese puerto, porque otro origen bloquea `get-session` por CORS y no por CSP.

### Comprobación local de la imagen

```sh
docker build -f apps/web/Dockerfile --build-arg VITE_CONVEX_URL=https://<deployment>.convex.cloud --build-arg VITE_CONVEX_SITE_URL=https://<deployment>.convex.site -t ceretime-web .
docker run --rm -p 8080:8080 ceretime-web
curl -sI http://localhost:8080/estudiante
```

La respuesta debe ser `200` con las cuatro cabeceras de `security-headers.json`. Para probar el inicio de sesión en `http://localhost:8080`, ese origen debe estar autorizado en el deployment.

### Comprobación después de integrar

Cuando termine el job de producción, ejecuta `curl -sI https://ceretime.inf.uct.cl/`. Deben aparecer las cuatro cabeceras con los valores de `security-headers.json`. Abre la Web, inicia sesión con Google y confirma que la sesión y los datos en tiempo real de Convex funcionan sin errores de CSP en la consola. Si el acceso falla, revierte o corrige el cambio de inmediato; si faltan las cabeceras, comprueba que el job terminó en ese commit y que Kubero reinició la app con la imagen nueva.
