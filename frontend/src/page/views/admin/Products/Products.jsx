import "./Products.css";
import { useState } from "react";
import { useCategories } from "../../../hooks/useCategories";
import { useBranches } from "../../../hooks/useBranches";
import { useCreateProductMutation, useLazyLookupProductByBarcodeQuery } from "../../../../api/bffApi";
import { getErrorMessage } from "../../../../api/client";

import CreateBranch from "./components/CreateBranch";
import CreateCategory from "./components/CreateCategory";

const EMPTY_PRODUCT = {
  codigo_de_barras: "",
  descripcion: null,
  imagen_url: null,
  precio: "",
  stock: "",
  sucursal: "",
  categoria: "",
  medida: "false",
};

const Products = () => {
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [createdProduct, setCreatedProduct] = useState("");
  const [createProduct, { isLoading, error }] = useCreateProductMutation();
  const [lookupProduct, lookup, { lastArg }] = useLazyLookupProductByBarcodeQuery();
  const branches = useBranches();
  const categories = useCategories();

  const [showBranch, setShowBranch] = useState(false);
  const [showCategory, setShowCategory] = useState(false);

  const barcode = form.codigo_de_barras.trim();
  const lookupMatchesBarcode = lastArg === barcode;
  const suggestion = lookupMatchesBarcode ? lookup.currentData : undefined;
  const lookingUp = lookupMatchesBarcode && lookup.isFetching;
  const lookupError = lookupMatchesBarcode && lookup.error;
  // Explicit edits take precedence over suggestions for the current barcode.
  const description = form.descripcion ?? suggestion?.descripcion ?? "";
  const imageUrl = form.imagen_url ?? suggestion?.imagen_url ?? "";

  const handleChange = (e) => {
    const { name, value } = e.target;
    setCreatedProduct("");
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const searchBarcode = () => {
    if (barcode && !lookingUp && !isLoading) lookupProduct(barcode, true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;

    const payload = {
      codigo_de_barras: barcode,
      descripcion: description,
      imagen_url: imageUrl.trim(),
      precio: form.precio,
      stock: form.stock,
      sucursal: form.sucursal,
      categoria: form.categoria,
      medida: form.medida === "true",
    };

    try {
      const product = await createProduct(payload).unwrap();
      setCreatedProduct(product.descripcion);
      setForm(EMPTY_PRODUCT);
    } catch {
      return;
    }
  };

  return (
    <div>
      <h1>Productos</h1>
      <div className="admin-form-card">
        <h3 className="admin-form-title">Crear producto</h3>
        <form onSubmit={handleSubmit} className="admin-form">
          <div className="admin-form-grid">
            <div className="admin-form-field product-barcode">
              <label htmlFor="new-product-barcode">Código de barras</label>
              <div className="product-barcode-controls">
                <input
                  id="new-product-barcode"
                  type="text"
                  name="codigo_de_barras"
                  autoComplete="off"
                  maxLength={32}
                  value={form.codigo_de_barras}
                  onChange={handleChange}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    searchBarcode();
                  }}
                />
                <button
                  type="button"
                  className="admin-form-btn admin-form-btn--secondary"
                  disabled={!barcode || lookingUp || isLoading}
                  onClick={searchBarcode}
                >
                  {lookingUp ? "Buscando…" : "Buscar por código"}
                </button>
              </div>
              {lookupError && <p className="product-lookup-message" role="alert">{getErrorMessage(lookupError)}</p>}
              {!lookingUp && !lookupError && suggestion?.encontrado === false && (
                <p className="product-lookup-message" role="status">
                  Código sin ficha en Open Food Facts. Podés completar el producto manualmente.
                </p>
              )}
              {!lookingUp && !lookupError && suggestion?.encontrado && (
                <p className="product-lookup-message" role="status">
                  Producto encontrado. Revisá la sugerencia y completá los datos de tu local.
                </p>
              )}
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-description">Descripción</label>
              <input
                id="new-product-description"
                type="text"
                name="descripcion"
                required
                maxLength={255}
                value={description}
                onChange={handleChange}
              />
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-image">URL de la foto</label>
              <input
                id="new-product-image"
                type="url"
                name="imagen_url"
                maxLength={500}
                value={imageUrl}
                onChange={handleChange}
              />
              {/^https?:\/\//i.test(imageUrl) && (
                <div className="product-photo-preview">
                  <img
                    src={imageUrl}
                    alt="Vista previa de la foto del producto"
                    key={imageUrl}
                    onError={(event) => { event.currentTarget.hidden = true; }}
                  />
                  {suggestion?.imagen_url === imageUrl && (
                    <a href={`https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`} target="_blank" rel="noreferrer">
                      Foto de Open Food Facts
                    </a>
                  )}
                </div>
              )}
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-price">Precio</label>
              <input
                id="new-product-price"
                type="number"
                name="precio"
                required
                step="0.01"
                value={form.precio}
                onChange={handleChange}
              />
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-stock">Stock</label>
              <input
                id="new-product-stock"
                type="number"
                name="stock"
                required
                step={form.medida === "true" ? "0.001" : "1"}
                min="0"
                placeholder="Stock"
                value={form.stock}
                onChange={handleChange}
              />
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-branch">Sucursal</label>
              <select
                id="new-product-branch"
                name="sucursal"
                required
                value={form.sucursal}
                onChange={handleChange}
              >
                <option value="">Seleccione una sucursal</option>
                {branches.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.localidad} - {s.direccion}
                  </option>
                ))}
              </select>
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-category">Categoría</label>
              <select
                id="new-product-category"
                name="categoria"
                required
                value={form.categoria}
                onChange={handleChange}
              >
                <option value="">Seleccione una categoría</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.descripcion}
                  </option>
                ))}
              </select>
            </div>
            <div className="admin-form-field">
              <label htmlFor="new-product-measure">Medida</label>
              <select
                id="new-product-measure"
                name="medida"
                value={form.medida}
                onChange={handleChange}
              >
                <option value="false">Unidad</option>
                <option value="true">KG</option>
              </select>
            </div>
          </div>

          {error && <p role="alert">{getErrorMessage(error)}</p>}
          {createdProduct && <p role="status">Producto «{createdProduct}» creado.</p>}
          <div className="admin-form-actions">
            <button type="submit" disabled={isLoading} className="admin-form-btn admin-form-btn--primary">Crear Producto</button>
          </div>
        </form>
      </div>

      {/* FABs */}
      <div className="fab-container" aria-hidden={false}>
        <div className="fab-row">
          <div style={{ display: "flex", alignItems: "center" }}>
            <span className="fab-label">Nueva categoría</span>
            <button
              className="fab"
              title="Crear categoría"
              onClick={() => setShowCategory(true)}
            >
              +
            </button>
          </div>
        </div>

        <div className="fab-row">
          <div style={{ display: "flex", alignItems: "center" }}>
            <span className="fab-label">Nueva sucursal</span>
            <button
              className="fab small"
              title="Crear sucursal"
              onClick={() => setShowBranch(true)}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {showBranch && (
        <CreateBranch
          onClose={() => setShowBranch(false)}
        />
      )}
      {showCategory && (
        <CreateCategory
          onClose={() => setShowCategory(false)}
        />
      )}
    </div>
  );
};

export default Products;
