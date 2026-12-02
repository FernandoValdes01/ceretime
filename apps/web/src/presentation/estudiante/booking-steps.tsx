import { Icon } from "../shared/icon.tsx";

/**
 * Pasos de la reserva del Estudiante (TI2-177), inspirados en el indicador del
 * mockup. La Web tiene dos pantallas reales (elegir horario y confirmar), así
 * que no se muestran pasos inexistentes como «servicio» o «tus datos»: la
 * atención ya pertenece a un acompañamiento y los datos vienen de la cuenta.
 *
 * El paso actual se dice en texto («Paso 1 de 2») y se marca con
 * `aria-current="step"`; el círculo y la línea son solo apoyo visual.
 */
const BOOKING_STEPS = ["Elige el horario", "Confirma tu reserva"] as const;

export function BookingSteps({ current }: { current: 1 | 2 }) {
  return (
    <div className="mb-6 flex flex-col gap-3 text-left">
      <p className="m-0 font-semibold text-on-surface-variant">
        Paso {current} de {BOOKING_STEPS.length}: {BOOKING_STEPS[current - 1]}
      </p>
      <ol aria-label="Pasos de la reserva" className="m-0 flex list-none items-center gap-3 p-0">
        {BOOKING_STEPS.map((label, index) => {
          const step = index + 1;
          const done = step < current;
          const active = step === current;
          return (
            <li
              key={label}
              aria-current={active ? "step" : undefined}
              className="flex min-w-0 flex-1 items-center gap-3"
            >
              <span
                aria-hidden="true"
                className={`flex size-9 shrink-0 items-center justify-center rounded-full border-2 font-semibold ${
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : done
                      ? "border-primary bg-surface-container-lowest text-primary"
                      : "border-outline-variant bg-surface-container-lowest text-on-surface-variant"
                }`}
              >
                {done ? <Icon name="check" className="size-5" /> : step}
              </span>
              <span
                className={active ? "font-semibold text-on-surface" : "text-on-surface-variant"}
              >
                {label}
                {done ? <span className="sr-only"> (completado)</span> : null}
              </span>
              {step < BOOKING_STEPS.length ? (
                <span
                  aria-hidden="true"
                  className={`h-1 min-w-0 flex-1 rounded-full ${done ? "bg-primary" : "bg-outline-variant"}`}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
