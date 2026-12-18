import "./BackupPage.css";
import { useState } from "react";
import BackupImport from "../../../../components/BackupImport/BackupImport";
import { getErrorMessage } from "../../../../api/client";
import { downloadBackup } from "../../../../api/backup";

function BackupPage() {
  const [statusMessage, setStatusMessage] = useState("");

  const exportBackup = async () => {
    try {
      await downloadBackup();
    } catch (error) {
      setStatusMessage(getErrorMessage(error));
    }
  };

  return (
    <div style={{ padding: "20px" }}>
      <h2>Respaldos</h2>
      <button onClick={exportBackup}>Exportar datos</button>
      <br />
      <br />
      <BackupImport onImported={setStatusMessage} />
      {statusMessage && <p role="status">{statusMessage}</p>}
    </div>
  );
}

export default BackupPage;
