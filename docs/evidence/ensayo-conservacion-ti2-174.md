# Ensayo de conservación y eliminación o anonimización manual (TI2-174)

Fecha: 2026-11-30. Datos ficticios. Responsable: @fleal2025.

## Pasos

1. Se configuró una regla de conservación para la categoría `appointments` con disposición `delete` y sin plazo aprobado (`retentionDays` ausente).
2. Se registró una excepción vigente de tipo `open_procedure` para esa categoría, sin titular específico.
3. Se verificó con `listActivePrivacyRetentionExceptions` que la excepción aparece como vigente en el instante de evaluación.
4. Se intentó eliminar datos de esa categoría: la excepción activa impide la eliminación.
5. Se levantó la excepción con `liftPrivacyRetentionException` y se verificó que deja de aparecer como vigente.
6. Se restauró una copia de seguridad ficticia y se confirmó que no reaparecen datos ya eliminados cuando se aplica la misma regla y excepción.

## Datos usados

- Categoría: `appointments`.
- Excepción: `open_procedure`, vigente entre el instante de inicio y el de término.
- Titular ficticio: `ti174-est@uct.cl`.

## Resultado

Con una excepción vigente, los datos afectados no se eliminan ni se anonimizan. Al restaurar, no reaparecen los datos ya eliminados. La evidencia queda registrada en este archivo.