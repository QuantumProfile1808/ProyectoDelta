import { useState } from "react";
import { FiArrowRight, FiBox, FiEye, FiEyeOff, FiLock, FiUser } from "react-icons/fi";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../../../AuthContext";
import "../../../../components/Access/Access.css";

export const Login = () => {
  const { user, login, loading, error } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setFailed(false);
    setFailed(!(await login(username, password)));
  }

  // Redirect authenticated users even if they return here through browser history.
  if (user) return <Navigate to={user.is_staff ? "/dashboard" : "/User"} replace />;

  const loginError = error && error !== "No active account found with the given credentials"
    ? error : "Revisá el usuario y la contraseña.";

  return (
    <main className="access-page">
      <div className="access-layout">
        <aside className="access-brand" aria-label="Stock Manager">
          <span className="access-brand-icon"><FiBox aria-hidden="true" /></span>
          <strong>Stock Manager</strong>
          <p>Inventario, ventas y caja</p>
        </aside>
        <section className="access-card" aria-labelledby="sign-in-title">
          <h1 id="sign-in-title">Iniciar sesión</h1>
          <form className="access-form" onSubmit={handleLogin}>
            <div className="access-field">
              <label htmlFor="username">Usuario</label>
              <div className="access-input">
                <FiUser aria-hidden="true" />
                <input id="username" name="username" autoComplete="username" required
                  value={username} onChange={(event) => setUsername(event.target.value)} />
              </div>
            </div>
            <div className="access-field">
              <label htmlFor="password">Contraseña</label>
              <div className="access-input">
                <FiLock aria-hidden="true" />
                <input id="password" name="password" type={showPassword ? "text" : "password"}
                  autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                <button type="button" aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                </button>
              </div>
            </div>
            {failed && <p className="access-error" role="alert">{loginError}</p>}
            <button type="submit" className="access-action" disabled={loading}>
              {loading ? "Ingresando…" : "Ingresar"} <FiArrowRight aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </main>
  );
};
