import React, { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { initializeUser, loginUser, logoutUser } from "./store/authSlice";
import LogoutShiftDialog from "./components/Modal/LogoutShiftDialog";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const dispatch = useDispatch();
  const { user, loading, initialized, error } = useSelector((state) => state.auth);
  const [logoutRequested, setLogoutRequested] = useState(false);

  const finishLogout = useCallback(() => {
    setLogoutRequested(false);
    return dispatch(logoutUser());
  }, [dispatch]);

  useEffect(() => {
    dispatch(initializeUser());
  }, [dispatch]);

  useEffect(() => {
    if (!user) setLogoutRequested(false);
  }, [user]);

  const value = useMemo(
    () => ({
      user,
      loading,
      error,
      login: async (username, password) => {
        try {
          return await dispatch(loginUser({ username, password })).unwrap();
        } catch (error) {
          console.error("Login failed:", error);
          return null;
        }
      },
      logout: () => {
        if (user?.perfil?.sucursal?.id) setLogoutRequested(true);
        else finishLogout();
      },
    }),
    [dispatch, error, finishLogout, loading, user]
  );

  if (!initialized) {
    return <div>Cargando...</div>;
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
      {logoutRequested && user && (
        <LogoutShiftDialog onCancel={() => setLogoutRequested(false)} onLogout={finishLogout} />
      )}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => React.useContext(AuthContext);
export default AuthContext;
