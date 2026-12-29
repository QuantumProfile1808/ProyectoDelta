import { apiFetch } from "../../../../api/client";
import "./Users.css";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowLeft, FiShield, FiUserPlus, FiUser, FiKey, FiEye, FiEyeOff, FiChevronDown, FiCheck } from "react-icons/fi";

import { useBranches } from "../../../hooks/useBranches";



const Users = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    username: "",
    password: "",
    first_name: "",
    last_name: "",
    dni: "",
    sucursal: "",
    is_staff: false,
  });

  const branches = useBranches();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);


  const handleChange = e => {
    const { name, value, type, checked } = e.target;
    const fieldValue = name === "dni" ? value.replace(/\D/g, "") : value;
    setForm(prevForm => ({
      ...prevForm,
      [name]: type === "checkbox" ? checked : fieldValue,
    }));
  };
  //Handle form changes
  const handleSubmit = async e => {
    e.preventDefault();
    setLoading(true);

    try {
      // Create user
      const user = await apiFetch("/api/users/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username,
          password: form.password,
          first_name: form.first_name,
          last_name: form.last_name,
          is_staff: form.is_staff,
        }),
      });

      // Create profile
      await apiFetch("/api/perfil/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user: user.id,
          sucursal: Number(form.sucursal) || null,
          permiso: form.is_staff ? 1 : 2,
          dni: form.dni,
        }),
      });

      navigate("/dashboard/tablausuario", { replace: true });

    } catch (err) {
      console.error("Network or unexpected error:", err);
      alert("Error de red: " + (err.message || err));
    } finally {
      setLoading(false); // Always release the loading state.
    }
  };

  return (
    <div className="new-user">
      <Link to="/dashboard/tablausuario" className="user-back">
        <FiArrowLeft aria-hidden="true" /> Volver a usuarios
      </Link>
      <form onSubmit={handleSubmit} autoComplete="off">
        <header className="user-heading">
          <FiUserPlus aria-hidden="true" />
          <div>
            <h1>Nuevo usuario</h1>
            <p>Completá todos los campos para crear la cuenta.</p>
          </div>
        </header>

        <section>
          <h2><FiUser aria-hidden="true" /> Datos personales</h2>
          <div className="user-fields">
            <label>Nombre
              <input name="first_name" placeholder="Ej. Martina" value={form.first_name} onChange={handleChange} required />
            </label>
            <label>Apellido
              <input name="last_name" placeholder="Ej. López" value={form.last_name} onChange={handleChange} required />
            </label>
            <label>DNI
              <input name="dni" inputMode="numeric" placeholder="Ej. 30123456" value={form.dni} onChange={handleChange} required />
            </label>
            <label>Sucursal
              <span className="user-control">
                <select name="sucursal" value={form.sucursal} onChange={handleChange} required>
                  <option value="">Seleccioná una sucursal</option>
                  {branches.map(s => (
                    <option key={s.id} value={s.id}>{s.localidad} - {s.direccion}</option>
                  ))}
                </select>
                <FiChevronDown aria-hidden="true" />
              </span>
            </label>
          </div>
        </section>

        <section>
          <h2><FiKey aria-hidden="true" /> Acceso y permisos</h2>
          <div className="user-fields">
            <label>Usuario
              <input name="username" placeholder="Ej. martina.lopez" value={form.username} onChange={handleChange} required />
            </label>
            <div>
              <label htmlFor="new-password">Contraseña</label>
              <div className="user-control">
                <input id="new-password" name="password" type={showPassword ? "text" : "password"}
                  autoComplete="new-password" placeholder="Ingresá una contraseña" value={form.password} onChange={handleChange} required />
                <button type="button" aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  onClick={() => setShowPassword(show => !show)}>
                  {showPassword ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>
            </div>
          </div>
          <label className="user-permission">
            <FiShield aria-hidden="true" />
            <span>
              ¿Es administrador?
              <small aria-hidden="true">{form.is_staff ? "Con acceso al panel de administración" : "Sin acceso al panel de administración"}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              name="is_staff"
              checked={form.is_staff}
              onChange={handleChange}
            />
            <span className="user-switch" aria-hidden="true" />
          </label>

        </section>

        <footer className="user-actions">
          <Link to="/dashboard/tablausuario">Cancelar</Link>
          <button type="submit" disabled={loading}>
            <FiCheck aria-hidden="true" /> {loading ? "Guardando..." : "Crear usuario"}
          </button>
        </footer>
      </form>
    </div>
  );
};

export default Users;
