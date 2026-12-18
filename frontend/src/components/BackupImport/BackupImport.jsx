import { useEffect, useId, useRef, useState } from "react";
import { useImportBackupMutation, usePreviewBackupMutation } from "../../api/bffApi";
import { backupForm } from "../../api/backup";
import { getErrorMessage } from "../../api/client";
import "./BackupImport.css";

export default function BackupImport({ className, disabled = false, onImported }) {
  const input = useRef(null);
  const dialog = useRef(null);
  const titleId = useId();
  const warningId = useId();
  const [candidate, setCandidate] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [importError, setImportError] = useState("");
  const [previewBackup, { isLoading: preparing }] = usePreviewBackupMutation();
  const [importBackup, { isLoading: importing }] = useImportBackupMutation();

  useEffect(() => {
    const modal = dialog.current;
    if (candidate && !modal.open) modal.showModal();
    if (!candidate && modal.open) modal.close();
  }, [candidate]);

  async function selectFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreviewError("");
    setImportError("");
    try {
      // Keep the reviewed file so confirmation restores that same copy.
      const counts = await previewBackup(backupForm(file)).unwrap();
      setCandidate({ file, counts });
    } catch (error) {
      setPreviewError(getErrorMessage(error));
    }
  }

  async function confirmImport() {
    if (importing || disabled) return;
    setImportError("");
    try {
      const result = await importBackup(backupForm(candidate.file)).unwrap();
      setCandidate(null);
      onImported(result.mensaje || "Importación completada.");
    } catch (error) {
      setImportError(getErrorMessage(error));
    }
  }

  function cancel(event) {
    event.preventDefault();
    if (!importing) setCandidate(null);
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || preparing || importing}
        onClick={() => input.current?.click()}
      >
        {preparing ? "Revisando archivo…" : "Importar"}
      </button>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={selectFile} />
      {previewError && <p role="alert">{previewError}</p>}
      <dialog ref={dialog} className="backup-preview" onCancel={cancel} aria-labelledby={titleId} aria-describedby={warningId}>
        {candidate && (
          <>
            <h3 id={titleId}>Vista previa del respaldo</h3>
            <p>{candidate.file.name}</p>
            <dl>
              <dt>Productos</dt><dd>{candidate.counts.productos}</dd>
              <dt>Promociones</dt><dd>{candidate.counts.promociones}</dd>
              <dt>Movimientos</dt><dd>{candidate.counts.movimientos}</dd>
              <dt>Ventas</dt><dd>{candidate.counts.ventas}</dd>
              <dt>Turnos</dt><dd>{candidate.counts.turnos ?? 0}</dd>
              <dt>Cuentas en la copia</dt><dd>{candidate.counts.cuentas}</dd>
            </dl>
            <p id={warningId}>Al confirmar, se reemplazarán los datos actuales por los del respaldo.</p>
            {importError && <p role="alert">{importError}</p>}
            <div className="backup-preview-actions">
              <button type="button" disabled={importing} onClick={cancel}>Cancelar</button>
              <button type="button" disabled={importing || disabled} onClick={confirmImport}>
                {importing ? "Restaurando…" : "Confirmar restauración"}
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
