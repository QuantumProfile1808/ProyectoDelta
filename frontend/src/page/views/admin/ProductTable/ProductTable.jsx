import "./ProductTable.css";
// Product table.
import { useId, useState } from "react";
import { FaEdit, FaMinus, FaPlus } from "react-icons/fa";
import { Link, useSearchParams } from "react-router-dom";

import EditProductModal from "./components/EditProductModal";
import ShiftDialog from "../../../../components/Modal/ShiftDialog";
import { useBranches } from "../../../hooks/useBranches";
import { useCategories } from "../../../hooks/useCategories";
import { useResponsiveItemsPerPage } from "../../../hooks/useProductPageSize";
import { useProfile } from "../../../hooks/useProfile";
import { useGetCatalogQuery, useUpdateProductMutation, useCreateMovementMutation } from "../../../../api/bffApi";
import { getErrorMessage } from "../../../../api/client";
import { formatStock } from "../../../../utils/stock";
import { useAuth } from "../../../../AuthContext";
import { formatCurrency } from "../../../../utils/payments";

function AddStock({ product, onClose, onSave, saving }) {
  const quantityId = useId();
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const normalized = quantity.trim().replace(",", ".");
    const numericValue = Number(normalized);

    if (!/^\d*(?:\.\d{1,3})?$/.test(normalized) || !Number.isFinite(numericValue) || numericValue <= 0) {
      setError("Ingresá una cantidad mayor que cero, con hasta tres decimales.");
      return;
    }

    // Unit quantities must be integers.
    if (!product.medida && !Number.isInteger(numericValue)) {
      setError("Este producto solo acepta unidades enteras.");
      return;
    }

    setError("");
    try {
      await onSave(numericValue);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <ShiftDialog
      title={`Agregar stock a ${product.descripcion}`}
      description={`Stock actual: ${formatStock(product)}`}
      onCancel={saving ? undefined : onClose}
    >
      <form className="inventory-stock-form" onSubmit={handleSubmit}>
        <label htmlFor={quantityId}>{product.medida ? "Cantidad en kg" : "Cantidad en unidades"}</label>
        <div className="cashier-shift-input">
          <input
            id={quantityId}
            type="text"
            inputMode={product.medida ? "decimal" : "numeric"}
            autoComplete="off"
            autoFocus
            required
            readOnly={saving}
            value={quantity}
            onChange={(event) => { setQuantity(event.target.value); setError(""); }}
          />
        </div>
        {error && <p className="cashier-shift-error" role="alert">{error}</p>}
        <div className="cashier-shift-actions">
          <button type="button" onClick={onClose} className="cashier-shift-secondary" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="cashier-shift-primary" disabled={saving}>
            {saving ? "Guardando…" : "Agregar stock"}
          </button>
        </div>
      </form>
    </ShiftDialog>
  );
}

function productFormValues(product = {}) {
  return {
    descripcion: product.descripcion ?? "",
    precio: String(product.precio ?? ""),
    stock: String(product.stock ?? 0),
    sucursal: String(product.sucursal ?? ""),
    categoria: String(product.categoria ?? ""),
    medida: Boolean(product.medida),
    imagen_url: product.imagen_url ?? "",
  };
}

const ProductTable = () => {
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [formValues, setFormValues] = useState(() => productFormValues());
  const [selectedProduct, setSelectedProduct] = useState(null);
  const branch = useBranches();
  const category = useCategories();
  const [showInactive, setShowInactive] = useState(false);
  const profile = useProfile();
  const { user } = useAuth();
  // Filters
  const [productFilter, setProductFilter] = useState("");
  const [params, setParams] = useSearchParams();
  const stockFilter = params.get("stock") ?? "";
  const [categoryFilter, setCategoryFilter] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = useResponsiveItemsPerPage();

  const { currentData, isLoading, isFetching, error, refetch } = useGetCatalogQuery(
    { inactivos: showInactive }, { skip: !user }
  );
  const productList = currentData?.productos ?? [];
  const [updateProduct, { isLoading: savingProduct }] = useUpdateProductMutation();
  const [createMovement, { isLoading: savingStock }] = useCreateMovementMutation();

  const openPopup = (product) => setSelectedProduct(product);
  const closePopup = () => setSelectedProduct(null);

  const changeStatus = async (id, is_active) => {
    try {
      await updateProduct({ id, is_active }).unwrap();
    } catch (error) {
      alert(getErrorMessage(error));
    }
  };
  const deactivateProduct = (id) => changeStatus(id, false);
  const reactivateProduct = (id) => changeStatus(id, true);

  const saveStock = async (quantity) => {
    if (savingStock) return;
    await createMovement({
      producto: selectedProduct.id,
      usuario: profile?.user?.id || user?.id,
      tipo_de_movimiento: "entrada",
      cantidad: quantity,
      descripcion: "Ingreso de stock para " + selectedProduct.descripcion,
      fecha: new Date().toISOString().split("T")[0],
      hora: new Date().toLocaleTimeString("es-AR", { hour12: false }),
    }).unwrap();
    closePopup();
    alert("Stock agregado correctamente");
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setFormValues(productFormValues(product));
    setShowEditModal(true);
  };

  const closeEditModal = () => {
    setShowEditModal(false);
    setEditingProduct(null);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingProduct || savingProduct) return;

    const original = productFormValues(editingProduct);
    const submitted = { ...formValues, imagen_url: formValues.imagen_url.trim() };
    // Send only edits so a photo change does not overwrite newer stock.
    const changes = Object.entries(submitted).filter(([field, value]) => value !== original[field]);
    if (!changes.length) {
      closeEditModal();
      return;
    }

    try {
      await updateProduct({ id: editingProduct.id, ...Object.fromEntries(changes) }).unwrap();
      closeEditModal();
    } catch (err) {
      alert(getErrorMessage(err));
    }
  };

  if (isLoading || (isFetching && !currentData)) return <p role="status">Cargando productos...</p>;
  if (error) return <div role="alert">{getErrorMessage(error)} <button onClick={refetch}>Reintentar</button></div>;

  // Combined filters
  const searchTerm = productFilter.trim().toLowerCase();
  const outOfStock = productList.filter((product) => Number(product.stock) <= 0).length;
  const filteredProducts = productList.filter((p) => {
    const matchesProduct = !searchTerm ||
      p.descripcion?.toLowerCase().includes(searchTerm) ||
      p.codigo_de_barras?.toLowerCase().includes(searchTerm);
    const matchesCategory = categoryFilter
      ? p.categoria === parseInt(categoryFilter, 10)
      : true;
    const hasStock = Number(p.stock) > 0;
    const matchesStock = stockFilter === "sin-stock" ? !hasStock : stockFilter === "con-stock" ? hasStock : true;
    return matchesProduct && matchesCategory && matchesStock;
  });

  // Paginate filtered results
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const indexOfLastItem = page * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const paginatedProducts = filteredProducts.slice(
    indexOfFirstItem,
    indexOfLastItem
  );
  return (
    <div className="table-container">
      <header className="workspace-heading">
        <h1>Inventario</h1>
        <div className="workspace-heading-actions">
          <button type="button" className="admin-action"
            onClick={() => { setShowInactive(!showInactive); setCurrentPage(1); }}>
            {showInactive ? "Mostrar activos" : "Mostrar desactivados"}
          </button>
          <Link to="/dashboard/productos" className="admin-action admin-action--primary">
            <FaPlus aria-hidden="true" /> Nuevo producto
          </Link>
        </div>
      </header>
      <div className="workspace-tiles" role="group" aria-label="Filtrar por stock">
        {[["", "Todos", productList.length], ["sin-stock", "Sin stock", outOfStock],
          ["con-stock", "Con stock", productList.length - outOfStock]].map(([key, label, count]) => (
          <button key={label} type="button" className="workspace-tile" aria-pressed={stockFilter === key}
            onClick={() => { setParams(key ? { stock: key } : {}); setCurrentPage(1); }}>
            {label}<strong>{count}</strong>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="search-container">
        <input
          type="text"
          placeholder="Buscar por nombre o código"
          aria-label="Buscar por nombre o código"
          value={productFilter}
          onChange={(e) => {
            setProductFilter(e.target.value);
            setCurrentPage(1);
          }}
        />
        <select
          aria-label="Filtrar por categoría"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setCurrentPage(1);
          }}
        >
          <option value="">Todas las categorías</option>
          {category.map((c) => (
            <option key={c.id} value={c.id}>
              {c.descripcion}
            </option>
          ))}
        </select>
      </div>

      {/* Top pagination */}
      {totalPages > 1 && (
        <div className="pagination">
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

      {/* Table */}
      <div className="history-table-wrapper" tabIndex={0} role="region" aria-label="Tabla de inventario">
      <table className="table-products">
        <thead>
          <tr>
            <th>ID</th>
            <th>Nombre</th>
            <th>Precio</th>
            <th>Stock</th>
            <th>Sucursal</th>
            <th>Categoría</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {paginatedProducts.map((p) => (
            <tr key={p.id}>
              <td>{p.id}</td>
              <td>
                <div className="inventory-product">
                  {/^https?:\/\//i.test(p.imagen_url ?? "") && (
                    <img
                      className="inventory-product-thumbnail"
                      key={p.imagen_url}
                      src={p.imagen_url}
                      alt=""
                      loading="lazy"
                      onError={(event) => { event.currentTarget.hidden = true; }}
                    />
                  )}
                  <span>
                    {p.descripcion}
                    {p.codigo_de_barras && <small>{p.codigo_de_barras}</small>}
                  </span>
                </div>
              </td>
              <td>{formatCurrency(p.precio)}</td>
              <td>{formatStock(p)}</td>
              <td>
                {branch.find((s) => s.id === p.sucursal)?.localidad} -{" "}
                {branch.find((s) => s.id === p.sucursal)?.direccion}
              </td>
              <td>
                {category.find((c) => c.id === p.categoria)?.descripcion}
              </td>
              <td>
                <div className="inventory-actions">
                  {showInactive ? (
                    <button
                      className="btn-reactivar"
                      onClick={() => reactivateProduct(p.id)}
                    >
                      Reactivar
                    </button>
                  ) : (
                    <>
                      <button
                        className="btn-delete"
                        onClick={() => deactivateProduct(p.id)}
                        title="Desactivar"
                        aria-label="Desactivar producto"
                      >
                        <FaMinus aria-hidden="true" />
                      </button>
                      <button
                        className="btn-edit"
                        onClick={() => openEditModal(p)}
                        title="Editar"
                      >
                        <FaEdit />
                      </button>
                      <button
                        className="btn-add"
                        onClick={() => openPopup(p)}
                        title="Agregar stock"
                        aria-label="Agregar stock"
                      >
                        <FaPlus aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {paginatedProducts.length === 0 && (
            <tr>
              <td colSpan="7" style={{ textAlign: "center", padding: "12px" }}>
                Sin resultados
              </td>
            </tr>
          )}
        </tbody>
      </table>

      </div>

      {selectedProduct && (
        <AddStock
          product={selectedProduct}
          onClose={closePopup}
          onSave={saveStock}
          saving={savingStock}
        />
      )}

      <EditProductModal
        show={showEditModal}
        onClose={closeEditModal}
        onSubmit={handleEditSubmit}
        saving={savingProduct}
        formValues={formValues}
        onChange={setFormValues}
        sucursal={branch}
        categoria={category}
      />
    </div>
  );
};

export default ProductTable;
