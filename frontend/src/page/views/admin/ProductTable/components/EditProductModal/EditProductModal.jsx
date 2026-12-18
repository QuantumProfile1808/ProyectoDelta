import "./EditProductModal.css";
import { useState } from "react";
import PropTypes from "prop-types";
import { FaTimes, FaCheck } from "react-icons/fa";



const EditProductModal = ({
  show,
  onClose,
  onSubmit,
  saving,
  formValues,
  onChange,
  sucursal: branch,
  categoria: category,
}) => {
  const [failedImage, setFailedImage] = useState("");
  if (!show) return null;

  const imageUrl = formValues.imagen_url.trim();
  return (
    <div className="modal-backdrop">
      <div className="modal-content custom-edit-modal edit-product-modal">
        <h3 className="admin-form-title">Editar producto</h3>
        <form onSubmit={onSubmit} className="admin-form">
          <div className="admin-form-grid">
            <div className="admin-form-field">
              <label>Descripción</label>
              <input
                type="text"
                value={formValues.descripcion}
                onChange={(e) =>
                  onChange({ ...formValues, descripcion: e.target.value })
                }
              />
            </div>

            <div className="admin-form-field">
              <label>Precio</label>
              <input
                type="number"
                step="0.01"
                value={formValues.precio}
                onChange={(e) =>
                  onChange({
                    ...formValues,
                    precio: e.target.value,
                  })
                }
              />
            </div>

            <div className="admin-form-field">
              <label>Stock</label>
              <input
                type="number"
                step={formValues.medida ? "0.001" : "1"}
                min="0"
                required
                placeholder="Cantidad"
                value={formValues.stock}
                onChange={(e) => onChange({ ...formValues, stock: e.target.value })}
              />
            </div>

            <div className="admin-form-field">
              <label>Medida</label>
              <select
                value={formValues.medida ? "true" : "false"}
                onChange={(e) =>
                  onChange({ ...formValues, medida: e.target.value === "true" })
                }
              >
                <option value="false">Unidad</option>
                <option value="true">KG</option>
              </select>
            </div>

            <div className="admin-form-field">
              <label>Sucursal</label>
              <select
                value={String(formValues.sucursal)}
                onChange={(e) =>
                  onChange({ ...formValues, sucursal: e.target.value })
                }
              >
                <option value="">Seleccionar sucursal</option>
                {branch.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.localidad} - {s.direccion}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-field">
              <label>Categoría</label>
              <select
                value={String(formValues.categoria)}
                onChange={(e) =>
                  onChange({ ...formValues, categoria: e.target.value })
                }
              >
                <option value="">Seleccionar categoría</option>
                {category.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.descripcion}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-field edit-product-photo">
              <label htmlFor="edit-product-photo">URL de la foto</label>
              <input
                id="edit-product-photo"
                type="url"
                maxLength={500}
                value={formValues.imagen_url}
                onChange={(e) => {
                  setFailedImage("");
                  onChange({ ...formValues, imagen_url: e.target.value });
                }}
              />
              {/^https?:\/\//i.test(imageUrl) && (
                <div className="edit-product-photo-preview">
                  <img
                    key={imageUrl}
                    src={imageUrl}
                    alt="Vista previa de la foto del producto"
                    hidden={failedImage === imageUrl}
                    onError={() => setFailedImage(imageUrl)}
                    onLoad={() => setFailedImage("")}
                  />
                  {failedImage === imageUrl && <span role="status">No se pudo cargar la vista previa.</span>}
                </div>
              )}
              {formValues.imagen_url && (
                <button
                  type="button"
                  className="admin-form-btn admin-form-btn--secondary"
                  onClick={() => onChange({ ...formValues, imagen_url: "" })}
                  disabled={saving}
                >
                  Quitar foto
                </button>
              )}
            </div>
          </div>

          <div className="modal-buttons edit-modal-buttons">
            <button type="button" className="btn-cancel" onClick={onClose} aria-label="Cancelar edición" disabled={saving}>
              <FaTimes />
            </button>
            <button type="submit" className="btn-confirm" aria-label="Guardar cambios" disabled={saving}>
              <FaCheck />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

EditProductModal.propTypes = {
  show: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  saving: PropTypes.bool.isRequired,
  formValues: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  sucursal: PropTypes.array.isRequired,
  categoria: PropTypes.array.isRequired,
};

export default EditProductModal;
