import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { FiArchive, FiBarChart2, FiBox, FiClock, FiGrid, FiList, FiLogOut, FiMenu, FiShoppingBag, FiTag, FiUsers, FiX } from "react-icons/fi";
import { useAuth } from "../../../../AuthContext";
import "../../../../components/Layout/AdminWorkspace.css";
import "./Dashboard.css";

const sections = [
  { id: "", title: "Inicio", icon: FiGrid },
  { id: "tablaproductos", title: "Inventario", icon: FiBox, routes: ["productos"] },
  { id: "ventas", title: "Ventas", icon: FiBarChart2 },
  { id: "turnos", title: "Turnos", icon: FiClock },
  { id: "historial", title: "Historial", icon: FiList },
  { id: "tablapromociones", title: "Promociones", icon: FiTag, routes: ["promociones"] },
  { id: "tablausuario", title: "Usuarios", icon: FiUsers, routes: ["usuarios"] },
  { id: "backup", title: "Respaldos", icon: FiArchive },
];

export const Dashboard = () => {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  const dismissButton = useRef(null);
  const route = pathname.toLowerCase().split("/")[2] ?? "";
  const current = sections.find((section) => section.id === route || section.routes?.includes(route));
  const displayName = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;
  const branch = user.perfil?.sucursal;

  useEffect(() => {
    if (!menuOpen) return;
    dismissButton.current?.focus();
    const desktop = window.matchMedia("(min-width: 901px)");
    function resetMenu(event) {
      if (event.matches) setMenuOpen(false);
    }
    desktop.addEventListener("change", resetMenu);
    return () => desktop.removeEventListener("change", resetMenu);
  }, [menuOpen]);

  function closeMenu() {
    if (!menuOpen) return;
    setMenuOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }

  return (
    <div className="admin-workspace" onKeyDown={(event) => {
      if (event.key === "Escape" && menuOpen) closeMenu();
    }}>
      {menuOpen && <button type="button" className="workspace-scrim" aria-label="Cerrar menú" onClick={closeMenu} />}
      <aside className={`workspace-sidebar${menuOpen ? " is-open" : ""}`} id="workspace-sidebar">
        <div className="workspace-brand">
          <Link to="/dashboard" onClick={closeMenu}>
            <span className="workspace-brand-icon"><FiBox aria-hidden="true" /></span>
            <strong>Stock Manager</strong>
          </Link>
          <button type="button" className="workspace-dismiss" ref={dismissButton} aria-label="Cerrar menú" onClick={closeMenu}>
            <FiX aria-hidden="true" />
          </button>
        </div>
        <nav className="workspace-navigation" aria-label="Administración">
          {sections.map(({ id, title, icon }) => {
            const Icon = icon;
            return (
              <Link key={id} to={id ? `/dashboard/${id}` : "/dashboard"} onClick={closeMenu}
                aria-current={current?.id === id ? "page" : undefined}>
                <Icon aria-hidden="true" /> {title}
              </Link>
            );
          })}
        </nav>
        <button type="button" className="workspace-logout" onClick={logout}>
          <FiLogOut aria-hidden="true" /> Cerrar sesión
        </button>
      </aside>

      <div className="workspace-content" inert={menuOpen}>
        <header className="workspace-topbar">
          <div className="workspace-location">
            <button type="button" className="workspace-menu-button" ref={menuButton} aria-label="Abrir menú"
              aria-controls="workspace-sidebar" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <FiMenu aria-hidden="true" />
            </button>
            <span>Administración</span>
          </div>
          <div className="workspace-account">
            {branch && <Link className="admin-action workspace-cashier" to="/User">
              <FiShoppingBag aria-hidden="true" /> Abrir Caja
            </Link>}
            <span className="workspace-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
            <span className="workspace-account-name">{displayName}</span>
          </div>
        </header>
        <div className="workspace-main">
          <Outlet />
        </div>
      </div>
    </div>
  );
};
