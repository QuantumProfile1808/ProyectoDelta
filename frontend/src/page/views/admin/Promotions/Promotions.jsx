import { apiFetch } from "../../../../api/client";
import "./Promotions.css";
import { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Select from "react-select";



import useAvailableProducts from "../../../hooks/useAvailableProducts";

export default function Promotions() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState({
    nombre: "",
    tipo: "PORCENTAJE",
    porcentaje: "",
    precio_fijo: "",
    cantidad_requerida: "",
    cantidad_pagada: "",
    min_unidades: "",
    productos: [],
  });

  useEffect(() => {
    if (!isEdit) return;

    const loadPromotion = async () => {
      try {
        const data = await apiFetch(`/api/descuento/${id}/`);

        setForm({
          nombre: data.nombre || "",
          tipo: data.tipo,
          porcentaje: data.porcentaje || "",
          precio_fijo: data.precio_fijo || "",
          cantidad_requerida: data.cantidad_requerida || "",
          cantidad_pagada: data.cantidad_pagada || "",
          min_unidades: data.min_unidades || "",
          productos: (data.items || []).map((i) => ({
            value: i.producto,
            label: i.descripcion,
            cantidad: i.cantidad || 1,
          })),
        });
      } catch (err) {
        console.error("Failed to load promotion", err);
      }
    };

    loadPromotion();
  }, [id, isEdit]);

  const { availableProducts, productsLoading, productsError } =
    useAvailableProducts();
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState(null);

  const validateForm = () => {
    if (!form.nombre.trim()) return "El nombre es obligatorio.";

    if (form.tipo === "PORCENTAJE" && !form.porcentaje)
      return "Debes ingresar un porcentaje.";

    if (form.tipo === "PRECIO_FIJO") {
      if (!form.precio_fijo) return "Debes ingresar un precio fijo.";
      if (form.productos.length < 2)
        return "Un combo de precio fijo debe tener al menos 2 productos.";
    }

    if (
      form.tipo === "CANTIDAD" &&
      (!form.cantidad_requerida || !form.cantidad_pagada)
    )
      return "Debes ingresar cantidades requeridas y pagadas.";

    if (form.productos.length === 0) return "Seleccioná al menos un producto.";

    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const error = validateForm();
    if (error) {
      setFormError(error);
      return;
    }

    setLoading(true);
    setFormError(null);

    const payload = {
      nombre: form.nombre,
      tipo: form.tipo,
      porcentaje: form.porcentaje || null,
      precio_fijo: form.precio_fijo || null,
      cantidad_requerida: form.cantidad_requerida || null,
      cantidad_pagada: form.cantidad_pagada || null,
      min_unidades: form.min_unidades || null,
      productos:
        form.tipo === "PRECIO_FIJO"
          ? form.productos.map((p) => ({
              id: p.value,
              cantidad: p.cantidad || 1,
            }))
          : form.productos.map((p) => ({ id: p.value })),
    };

    const url = isEdit
      ? `/api/descuento/${id}/`
      : `/api/descuento/`;

    const method = isEdit ? "PUT" : "POST";

    try {
      await apiFetch(url, { method, body: JSON.stringify(payload) });
      alert(isEdit ? "Descuento actualizado!" : "Descuento creado!");
      navigate("/dashboard/tablapromociones");
    } catch (error) {
      setFormError(error.message || "Error al guardar el descuento.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-form-card">
      <header className="workspace-heading">
        <h1>{isEdit ? "Editar promoción" : "Nueva promoción"}</h1>
        <Link to="/dashboard/tablapromociones" className="admin-action">Volver a Promociones</Link>
      </header>
      <form onSubmit={handleSubmit} className="admin-form">
        <div className="admin-form-grid">
          <div className="admin-form-field">
            <label>Nombre del descuento</label>
            <input
              name="nombre"
              placeholder="Nombre del descuento"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            />
          </div>

          <div className="admin-form-field">
            <label>Tipo</label>
            <select
              name="tipo"
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value })}
            >
              <option value="PORCENTAJE">Porcentaje</option>
              <option value="PRECIO_FIJO">Precio fijo</option>
              <option value="CANTIDAD">2x1 / 3x2</option>
              <option value="MAYORISTA">Mayorista</option>
            </select>
          </div>
        </div>

        {form.tipo === "PORCENTAJE" && (
          <div className="admin-form-field">
            <label>% descuento</label>
            <input
              name="porcentaje"
              placeholder="% descuento"
              value={form.porcentaje}
              onChange={(e) => setForm({ ...form, porcentaje: e.target.value })}
            />
          </div>
        )}

        {form.tipo === "PRECIO_FIJO" && (
          <>
            <div className="admin-form-field">
              <label>Precio fijo</label>
              <input
                name="precio_fijo"
                placeholder="Precio fijo"
                value={form.precio_fijo}
                onChange={(e) => setForm({ ...form, precio_fijo: e.target.value })}
              />
            </div>
            {form.productos.length < 2 && (
              <p className="admin-form-error">
                Este tipo de descuento requiere al menos 2 productos para formar un combo.
              </p>
            )}
            {form.productos.length >= 2 && (
              <div className="combo-preview">
                <h4>Combo seleccionado</h4>
                <ul>
                  {form.productos.map((p, index) => (
                    <li key={p.value}>
                      <span>{p.label}</span>
                      <input
                        type="number"
                        min="1"
                        value={p.cantidad}
                        onChange={(e) => {
                          const newItems = [...form.productos];
                          newItems[index].cantidad = parseInt(e.target.value) || 1;
                          setForm({ ...form, productos: newItems });
                        }}
                      />
                      <span>unidades</span>
                    </li>
                  ))}
                </ul>
                <strong>Precio total: ${form.precio_fijo}</strong>
                <p>
                  Total unidades en combo: {form.productos.reduce((acc, p) => acc + (p.cantidad || 1), 0)}
                </p>
              </div>
            )}
          </>
        )}

        {form.tipo === "CANTIDAD" && (
          <div className="admin-form-grid">
            <div className="admin-form-field">
              <label>Cantidad requerida</label>
              <input
                name="cantidad_requerida"
                placeholder="Cantidad requerida"
                value={form.cantidad_requerida}
                onChange={(e) => setForm({ ...form, cantidad_requerida: e.target.value })}
              />
            </div>
            <div className="admin-form-field">
              <label>Cantidad pagada</label>
              <input
                name="cantidad_pagada"
                placeholder="Cantidad pagada"
                value={form.cantidad_pagada}
                onChange={(e) => setForm({ ...form, cantidad_pagada: e.target.value })}
              />
            </div>
          </div>
        )}

        {form.tipo === "MAYORISTA" && (
          <div className="admin-form-grid">
            <div className="admin-form-field">
              <label>Cantidad mínima</label>
              <input
                name="min_unidades"
                placeholder="Cantidad mínima"
                value={form.min_unidades}
                onChange={(e) => setForm({ ...form, min_unidades: e.target.value })}
              />
            </div>
            <div className="admin-form-field">
              <label>% descuento mayorista</label>
              <input
                name="porcentaje"
                placeholder="% descuento mayorista"
                value={form.porcentaje}
                onChange={(e) => setForm({ ...form, porcentaje: e.target.value })}
              />
            </div>
          </div>
        )}

        <div className="admin-form-field">
          <label htmlFor="promotion-products">Productos aplicables</label>
          {productsError && <p role="alert">{productsError}</p>}
          <div className="select-wrapper">
            <Select
              inputId="promotion-products"
              isMulti
              isLoading={productsLoading}
              options={availableProducts}
              value={form.productos}
              onChange={(selected) => {
                const updatedItems = selected.map((p) => {
                  const existing = form.productos.find((fp) => fp.value === p.value);
                  return form.tipo === "PRECIO_FIJO"
                    ? { ...p, cantidad: existing?.cantidad || 1 }
                    : { ...p };
                });
                setForm({ ...form, productos: updatedItems });
              }}
              placeholder="Buscar productos..."
              classNamePrefix="react-select"
            />
          </div>
        </div>

        {formError && <div className="admin-form-error">{formError}</div>}

        <div className="admin-form-actions">
          <button type="submit" className="admin-form-btn admin-form-btn--primary" disabled={loading || !!formError}>
            {loading ? "Guardando..." : isEdit ? "Actualizar descuento" : "Guardar descuento"}
          </button>
        </div>
      </form>
    </div>
  );
}
