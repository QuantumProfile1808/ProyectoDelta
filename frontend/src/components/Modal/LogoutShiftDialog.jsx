import { useEffect, useState } from "react";
import { useCloseShiftMutation, useLazyGetCurrentShiftQuery } from "../../api/bffApi";
import { getErrorMessage } from "../../api/client";
import ShiftDialog, { ShiftCashForm } from "./ShiftDialog";

export default function LogoutShiftDialog({ onCancel, onLogout }) {
  const [getCurrentShift] = useLazyGetCurrentShiftQuery();
  const [closeShift, { isLoading: closing }] = useCloseShiftMutation();
  const [shift, setShift] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // Check the shared drawer on every logout, including from the admin sidebar.
    getCurrentShift().unwrap().then(({ turno }) => {
      if (!active) return;
      if (turno) setShift(turno);
      else onLogout();
    }).catch((requestError) => {
      if (active) setError(getErrorMessage(requestError));
    });
    return () => { active = false; };
  }, [getCurrentShift, onLogout, attempt]);

  function checkAgain() {
    setError("");
    setShift(null);
    setAttempt((previous) => previous + 1);
  }

  async function closeAndLogout(efectivo) {
    setError("");
    try {
      // Keep the session until the server has recorded the cash count.
      await closeShift({ id: shift.id, efectivo }).unwrap();
      onLogout();
    } catch (requestError) {
      if (requestError.status === 409) {
        // Another cashier may have closed this turn while the dialog was open.
        checkAgain();
      } else {
        setError(getErrorMessage(requestError));
      }
    }
  }

  const description = error ? "La sesión sigue abierta. Podés volver a intentar."
    : "Consultando el estado de la caja…";

  return (
    <ShiftDialog
      title={shift ? "Cerrar caja y salir" : "Cerrar sesión"}
      description={shift
        ? `Contá el efectivo de caja para cerrar el turno #${shift.id} de la sucursal antes de salir.`
        : description}
      onCancel={closing ? undefined : onCancel}
    >
      {shift ? (
        <ShiftCashForm
          busy={closing}
          error={error}
          label="Efectivo contado"
          submitLabel="Cerrar turno y salir"
          cancelLabel="Cancelar"
          onSubmit={closeAndLogout}
          onCancel={onCancel}
        />
      ) : (
        <>
          {error && <p className="cashier-shift-error" role="alert">{error}</p>}
          <div className="cashier-shift-actions">
            <button type="button" className="cashier-shift-secondary" onClick={onCancel}>Cancelar</button>
            {error && <button type="button" className="cashier-shift-primary" onClick={checkAgain}>Reintentar</button>}
          </div>
        </>
      )}
    </ShiftDialog>
  );
}
