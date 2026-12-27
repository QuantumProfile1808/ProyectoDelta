import "./BackupPage.css";
import { useState } from "react";
import { FiDownload, FiUpload } from "react-icons/fi";
import BackupImport from "../../../../components/BackupImport/BackupImport";
import { getErrorMessage } from "../../../../api/client";
import { downloadBackup } from "../../../../api/backup";

function BackupPage() {
  const [statusMessage, setStatusMessage] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const exportBackup = async () => {
    setExporting(true);
    setExportError("");
    setStatusMessage("");
    try {
      await downloadBackup();
      setStatusMessage("Se descargó el respaldo.");
    } catch (error) {
      setExportError(getErrorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="table-container">
      <header className="workspace-heading"><h1>Respaldos</h1></header>
      <div className="backup-options">
        <article className="backup-option">
          <FiDownload aria-hidden="true" />
          <h2>Descargar respaldo</h2>
          <p>Guardá una copia JSON del inventario, las ventas y los turnos.</p>
          <button type="button" className="admin-action admin-action--primary" onClick={exportBackup} disabled={exporting}>
            {exporting ? "Exportando…" : "Exportar datos"}
          </button>
          {exportError && <p role="alert">{exportError}</p>}
        </article>
        <article className="backup-option">
          <FiUpload aria-hidden="true" />
          <h2>Restaurar un respaldo</h2>
          <p>Elegí un archivo JSON y revisá su contenido antes de reemplazar los datos.</p>
          <BackupImport className="admin-action" onImported={setStatusMessage} />
        </article>
      </div>
      {statusMessage && <p role="status">{statusMessage}</p>}
    </section>
  );
}

export default BackupPage;
