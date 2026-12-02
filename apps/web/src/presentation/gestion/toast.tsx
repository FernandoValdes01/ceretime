import "./toast.css";

/**
 * Aviso flotante abajo a la derecha (TI2-169), con su botón «Cerrar» (TI2-178).
 *
 * El mensaje se anuncia con `role="status"` y queda visible hasta que la
 * persona lo cierra o la pantalla muestra otro. Si el foco estaba en el botón
 * al cerrar, vuelve al contenido principal para no perderse en `<body>`.
 */
export function Toast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  function dismiss() {
    const hadFocus = Boolean(document.activeElement?.closest(".toast"));
    onDismiss();
    if (hadFocus) document.getElementById("contenido")?.focus();
  }

  return (
    <div className="toast">
      <p role="status" className="toast__message">
        {message}
      </p>
      <button type="button" className="toast__close" onClick={dismiss}>
        Cerrar
      </button>
    </div>
  );
}
