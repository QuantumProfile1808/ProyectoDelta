import { apiFetch } from "../../../../api/client";
import "./UserTable.css";
import { useState } from "react";
import { FaUserShield, FaPlus } from "react-icons/fa";
import { FiEdit } from "react-icons/fi";
import { Link } from "react-router-dom";
import EditUserModal from "./components/EditUserModal";

import { useProfiles } from "../../../hooks/useProfiles";
import { useResponsiveItemsPerPage } from "../../../hooks/useUserPageSize";

const UserTable = () => {
  const [profiles, setProfiles] = useProfiles();
  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [formValues, setFormValues] = useState({
    dni: "",
    first_name: "",
    last_name: "",
    username: "",
    password: "",
    role: "",
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState("");

  // Adjust page size to the window height.
  const itemsPerPage = useResponsiveItemsPerPage();

  const term = search.trim().toLowerCase();
  const matchingProfiles = profiles.filter(({ user, dni, sucursal }) =>
    [user.first_name, user.last_name, user.username, dni, sucursal?.localidad]
      .some((value) => String(value ?? "").toLowerCase().includes(term))
  );
  const totalPages = Math.max(1, Math.ceil(matchingProfiles.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const indexOfLastItem = page * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const paginatedProfiles = matchingProfiles.slice(indexOfFirstItem, indexOfLastItem);

  const toggleActive = async (userId, curr) => {
    const newItem = !curr;
    try {
      await apiFetch(`/api/users/${userId}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: newItem }),
      });

      setProfiles((prev) =>
        prev.map((u) =>
          u.user.id === userId
            ? { ...u, user: { ...u.user, is_active: newItem } }
            : u
        )
      );
    } catch (e) {
      console.error(e);
    }
  };

  const openEditModal = (userObj) => {
    setSelectedUser(userObj);
    setFormValues({
      dni: userObj.dni || "",
      first_name: userObj.user.first_name || "",
      last_name: userObj.user.last_name || "",
      username: userObj.user.username || "",
      password: "",
      role: userObj.user.is_staff ? "administrador" : "usuario",
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;

    const payload = {
      first_name: formValues.first_name,
      last_name: formValues.last_name,
      username: formValues.username,
      is_staff: formValues.role === "administrador",
    };

    try {
      const updated = await apiFetch(
        `/api/users/${selectedUser.user.id}/`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      setProfiles((prev) =>
        prev.map((u) =>
          u.user.id === updated.id
            ? { ...u, user: { ...u.user, ...updated }, dni: formValues.dni }
            : u
        )
      );
      setShowModal(false);
      setSelectedUser(null);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="history-container">
      <header className="workspace-heading">
        <div><h1>Usuarios</h1><p>{matchingProfiles.length} perfiles</p></div>
        <Link to="/dashboard/usuarios" className="admin-action admin-action--primary">
          <FaPlus aria-hidden="true" /> Nuevo usuario
        </Link>
      </header>
      <div className="search-container">
        <input type="search" aria-label="Buscar usuarios" placeholder="Nombre, usuario, DNI o sucursal"
          value={search} onChange={(event) => { setSearch(event.target.value); setCurrentPage(1); }} />
      </div>
      {totalPages > 1 && (
        <div className="pagination pagination-superior">
          <button
            onClick={() => setCurrentPage(page - 1)}
            disabled={page === 1}
          >
            Anterior
          </button>
          <span>
            Página {page} de {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage(page + 1)}
            disabled={page === totalPages}
          >
            Siguiente
          </button>
        </div>
      )}

      <div className="history-table-wrapper" tabIndex={0} role="region" aria-label="Tabla de usuarios">
      <table className="history-table">
        <thead className="history-table-encabezado">
          <tr className="history-row-encabezado">
            <th className="history-column">DNI</th>
            <th className="history-column">Nombre</th>
            <th className="history-column">Apellido</th>
            <th className="history-column">Usuario</th>
            <th className="history-column">Rol</th>
            <th className="history-column">Sucursal</th>
            <th className="history-column">Activo</th>
            <th className="history-column">Acciones</th>
          </tr>
        </thead>
        <tbody className="history-table-cuerpo">
          {paginatedProfiles.map((u) => (
            <tr key={u.id} className="history-row">
              <td className="history-cell">{u.dni || "-"}</td>
              <td
                className={`history-cell ${
                  u.user.is_active ? "" : "text-inactive"
                }`}
              >
                {u.user.first_name || "-"}
              </td>
              <td
                className={`history-cell ${
                  u.user.is_active ? "" : "text-inactive"
                }`}
              >
                {u.user.last_name || "-"}
              </td>
              <td className="history-cell">{u.user.username || "-"}</td>
              <td className="history-cell">
                {u.permiso?.descripcion ||
                  (u.user.is_staff ? "Administrador" : "Usuario")}
              </td>
              <td className="history-cell">
                {u.sucursal
                  ? `${u.sucursal.localidad} - ${u.sucursal.direccion}`
                  : "-"}
              </td>
              <td className="history-cell user-active-cell">
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={u.user.is_active}
                    onChange={() => toggleActive(u.user.id, u.user.is_active)}
                  />
                  <span className="slider round"></span>
                </label>
              </td>
              <td className="history-cell">
                <div className="user-row-actions">
                  <button
                    type="button"
                    className="user-edit-button"
                    title="Editar usuario"
                    aria-label={`Editar usuario ${u.user.username}`}
                    onClick={() => openEditModal(u)}
                  >
                    <FiEdit aria-hidden="true" />
                  </button>
                  {u.user.is_staff && (
                    <span className="icon-admin" title="Administrador">
                      <FaUserShield />
                    </span>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {!paginatedProfiles.length && <tr><td colSpan={8}>No se encontraron usuarios.</td></tr>}
        </tbody>
      </table>

      </div>

      <EditUserModal
        show={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleSubmit}
        formValues={formValues}
        onChange={setFormValues}
      />
    </div>
  );
};

export default UserTable;
