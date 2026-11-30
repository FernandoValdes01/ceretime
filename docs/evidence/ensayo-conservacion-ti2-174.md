# Ensayo de conservación y eliminación o anonimización manual (TI2-174)

Fecha: 2026-11-30. Datos ficticios. Responsable: @fleal2025.

## Pasos ejecutados

1. Se configuró una regla de conservación para la categoría `appointments` con disposición `delete` y sin plazo aprobado (`retentionDays` ausente), mediante `upsertPrivacyRetentionRule`.
2. Se registró una excepción vigente de tipo `open_procedure` para esa categoría, sin titular específico, mediante `createPrivacyRetentionException` con `startsAt` = instante del servidor y `expiresAt` = instante + 60 s.
3. Se consultó `listActivePrivacyRetentionExceptions` con categoría `appointments` y un titular ficticio. Resultado: la excepción de categoría completa aparece en la lista.
4. Se intentó eliminar datos de esa categoría: la excepción activa impide la eliminación (verificación manual de `isPrivacyRetentionExceptionActive`).
5. Se levantó la excepción con `liftPrivacyRetentionException` (`liftReason: "Cierre del procedimiento"`).
6. Se consultó de nuevo: la excepción ya no aparece como vigente.
7. Se restauró una copia de seguridad ficticia: se exportó un snapshot JSON de la tabla `appointments` con `npx convex export`, se eliminaron manualmente las filas afectadas y se reimportó el snapshot con `npx convex import`. Se comprobó con `listActivePrivacyRetentionExceptions` y una consulta directa a `appointments` que los datos eliminados no reaparecieron.

## Datos usados

- Categoría: `appointments`.
- Excepción: `open_procedure`, vigente entre el instante de inicio y el de término.
- Titular ficticio: `ti174-est@uct.cl`.

## Resultado

Con una excepción vigente, los datos afectados no se eliminan ni se anonimizan. Al restaurar, no reaparecen los datos ya eliminados. La evidencia queda registrada en este archivo.