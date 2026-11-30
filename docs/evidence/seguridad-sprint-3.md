# Evidencia de seguridad del Sprint 3 (TI2-180)

Registro de [TI2-180](https://linear.app/ceretime/issue/TI2-180): comprobar cifrado, sesiones, secretos y dependencias; restaurar un respaldo cifrado en un entorno aislado; y ejercitar un incidente con datos ficticios. Lo pendiente, fallido o bloqueado figura como parte faltante; no se declaran garantías de rendimiento ni de recuperación que no se hayan medido.

Estado: en curso. Este documento se completa a medida que avanza la rama.

## Decisiones previas

- **Volumen de prueba:** el dataset ficticio del deployment de desarrollo propio (`operations/fictitiousData:load`, ver `docs/dataset-ficticio.md`), tal como queda tras la carga. No se usa producción ni datos reales.
- **Contacto designado del ensayo:** la persona responsable del deployment de producción en TI2. Su correo no se escribe en el repositorio.

## Plan

<!-- cspell:ignore HSTS -->

1. **Cifrado en tránsito:** comprobar HTTPS y HSTS de la Web y del backend de producción, y que la Web no llame a orígenes sin TLS.
2. **Cifrado en almacenamiento y respaldos:** registrar qué cifra Convex y Kubero y qué no; el zip de `bunx convex export` no viene cifrado, así que se cifra antes de guardarlo.
3. **Sesiones:** duración, expiración, cierre de sesión y cookies de Better Auth (`Secure`, `HttpOnly`, `SameSite`).
4. **Secretos:** que no haya secretos versionados, que `.env*` esté ignorado y que la CI no los imprima.
5. **Dependencias:** `bun audit` (o equivalente) sobre el `bun.lock` actual, con los hallazgos clasificados.
6. **Restauración en un entorno aislado:** exportar el deployment de desarrollo, cifrar el zip, descifrarlo e importarlo en un backend Convex local y desechable; medir tiempos y verificar conteos por tabla, relaciones y que las guardias de permisos siguen negando.
7. **Ensayo de incidente:** detectar, contener, recuperar, registrar y avisar al contacto designado, sobre datos ficticios y sin avisos a la Agencia ni a titulares.
8. **Procedimiento:** `docs/procedimiento-incidentes.md`, con evaluación de riesgo y comunicaciones a responsable, Agencia y titulares cuando correspondan.

## Resultados

Pendiente.

## Aprobaciones pendientes

Fuera del alcance de TI2-180 y a cargo de la UCT: responsables, canales, evaluación de riesgo, comunicaciones y tiempos de respuesta ante incidentes (`docs/producto/ley-21719.md`).
