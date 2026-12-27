import { FiArrowRight, FiLock } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useAuth } from "../../../../AuthContext";
import "../../../../components/Access/Access.css";

export const NoStaff = () => {
  const { user } = useAuth();

  return (
    <main className="access-page">
      <section className="access-card access-restricted" aria-labelledby="restricted-title">
        <span className="access-brand-icon"><FiLock aria-hidden="true" /></span>
        <h1 id="restricted-title">Acceso restringido</h1>
        <p>Esta sección requiere una cuenta de administrador.</p>
        <Link className="access-action" to={user ? "/User" : "/login"}>
          {user ? "Ir a Caja" : "Iniciar sesión"} <FiArrowRight aria-hidden="true" />
        </Link>
      </section>
    </main>
  );
};

export default NoStaff;
