# Conservación de datos y eliminación o anonimización manual

Este documento describe cómo se configura la conservación de los datos personales en CERETI y el procedimiento manual para eliminar o anonimizar datos, sin borrado automático ni plazos institucionales inventados. Opera con datos ficticios; no es una política aprobada por la UCT.

## Configuración de la conservación

La conservación se configura por categoría de datos personales mediante `upsertPrivacyRetentionRule` (solo Administrador). Cada regla indica:

- `category`: categoría de datos (`accompaniment_requests`, `accompaniments`, `appointments`, etc.).
- `retentionDays`: plazo en días, opcional mientras la UCT no apruebe una duración.
- `disposition`: `delete` o `anonymize`.
- `legalBasisNote`: referencia institucional acotada, opcional.

No existe un plazo por defecto en código: si `retentionDays` está ausente, la categoría queda pendiente de definición por la UCT.

`listPrivacyRetentionRules` (solo Administrador) devuelve las reglas registradas, a lo sumo una por categoría, con `category`, `retentionDays?`, `disposition`, `legalBasisNote?` y `updatedAt`; una categoría sin regla no aparece. La Web del Administrador las muestra y edita en `/administrador/conservacion`: cada categoría del inventario indica su plazo («Sin plazo aprobado» si falta), qué ocurre al vencer y la referencia normativa, y se guarda con `upsertPrivacyRetentionRule` tras validar el plazo con `isValidPrivacyRetentionDays` y el largo de la referencia. Las excepciones siguen gestionándose por la API.

## Excepciones por obligación o procedimiento abierto

Una excepción suspende temporalmente la eliminación o anonimización de una categoría, acotada a un titular o a una solicitud de privacidad. Se registra con `createPrivacyRetentionException` (solo Administrador) indicando:

- `kind`: `legal_obligation` o `open_procedure`.
- `category`: categoría afectada.
- `subjectId`: titular afectado, opcional.
- `privacyRequestId`: solicitud de privacidad abierta asociada, opcional.
- `reference`: folio o código de control, acotado.
- `startsAt` y `expiresAt`: vigencia.

Mientras la excepción esté vigente (`isPrivacyRetentionExceptionActive`), los datos afectados no se eliminan ni se anonimizan. La excepción puede levantarse antes de su vencimiento con `liftPrivacyRetentionException`.

## Procedimiento manual de eliminación o anonimización

La ejecución es manual y queda a cargo del personal autorizado. Antes de eliminar o anonimizar:

1. Verificar que no exista una excepción vigente para la categoría y el titular (`listActivePrivacyRetentionExceptions`).
2. Verificar que no haya una solicitud de privacidad abierta que suspenda el tratamiento.
3. Identificar copias y respaldos: archivos `.ics` descargados, eventos de Google Calendar, registros de proveedores (Convex, Vercel, GitHub) y datos en el navegador. CERETI no controla esas copias.
4. Eliminar o anonimizar los datos en la base de datos según la disposición de la regla (`delete` o `anonymize`).
5. Registrar la operación en la evidencia del ensayo.

El ensayo con datos ficticios queda registrado en [docs/evidence/ensayo-conservacion-ti2-174.md](evidence/ensayo-conservacion-ti2-174.md).

## Prevención de reaparición al restaurar

Al restaurar una copia de seguridad o reimportar datos, se debe verificar que no reaparezcan datos que debieron eliminarse o anonimizarse. El procedimiento es:

1. Registrar la lista de filas eliminadas (sus `_id` y claves) antes de restaurar.
2. Exportar un snapshot con `npx convex export`.
3. Reimportar el snapshot con `npx convex import`; las filas eliminadas reaparecerán.
4. Volver a aplicar la eliminación sobre los datos restaurados usando la lista registrada.
5. Consultar la tabla afectada y confirmar que las filas eliminadas no quedaron.

El ensayo con datos ficticios confirmó que, tras aplicar el paso 4, la consulta final no muestra las filas eliminadas. La evidencia del ensayo queda registrada en `docs/evidence/ensayo-conservacion-ti2-174.md`.

No se ejecuta borrado automático: cada acción requiere una decisión manual y trazable.