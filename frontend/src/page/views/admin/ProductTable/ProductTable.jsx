import "./ProductTable.css";
// Product table.
import React, { useState } from "react";
import { FaCheck, FaEdit, FaMinus, FaPlus, FaTimes } from "react-icons/fa";
import { Link } from "react-router-dom";

import EditProductModal from "./components/EditProductModal";
import { useBranches } from "../../../hooks/useBranches";
import { useCategories } from "../../../hooks/useCategories";
import { useResponsiveItemsPerPage } from "../../../hooks/useProductPageSize";
import { useProfile } from "../../../hooks/useProfile";
import { useGetCatalogQuery, useUpdateProductMutation, useCreateMovementMutation } from "../../../../api/bffApi";
import { getErrorMessage } from "../../../../api/client";
import { formatStock } from "../../../../utils/stock";
import { useAuth } from "../../../../AuthContext";

function AddStock({ product, onClose, onSave }) {
  const [quantity, setQuantity] = useState("");
  if (!product) return null;

  const handleSubmit = () => {
    const normalized = String(quantity).replace(',', '.').trim();
    const numericValue = Number(normalized);

    if (!/^\d*(?:\.\d{1,3})?$/.test(normalized) || !Number.isFinite(numericValue) || numericValue <= 0) {
      alert("Ingrese un número válido");
      return;
    }

    // Unit quantities must be integers.
    if (!product.medida && !Number.isInteger(numericValue)) {
      alert("Este producto solo acepta unidades enteras");
      return;
    }

    onSave(numericValue);
    setQuantity("");
  };

  return (
    <div className="popup-overlay">
      <div className="popup">
        <h3>Agregar stock a {product.descripcion}</h3>

        <input
          type="text"
          inputMode={product.medida ? "decimal" : "numeric"}
          aria-label={product.medida ? "Cantidad en kg" : "Cantidad en unidades"}
          placeholder="Cantidad"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />

        <div className="popup-buttons">
          <button onClick={onClose} className="btn-cancel">
            <FaTimes />
          </button>
          <button onClick={handleSubmit} className="btn-confirm">
            <FaCheck />
          </button>
        </div>
      </div>
    </div>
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
    try {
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
    } catch (error) {
      alert(getErrorMessage(error));
    }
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
  const filteredProducts = productList.filter((p) => {
    const matchesProduct = !searchTerm ||
      p.descripcion?.toLowerCase().includes(searchTerm) ||
      p.codigo_de_barras?.toLowerCase().includes(searchTerm);
    const matchesCategory = categoryFilter
      ? p.categoria === parseInt(categoryFilter, 10)
      : true;
    return matchesProduct && matchesCategory;
  });

  // Paginate filtered results
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const paginatedProducts = filteredProducts.slice(
    indexOfFirstItem,
    indexOfLastItem
  );
  const totalPages = Math.max(
    1,
    Math.ceil(filteredProducts.length / itemsPerPage)
  );

  return (
    <div className="table-container">
      <button
        onClick={() => { setShowInactive(!showInactive); setCurrentPage(1); }}
        className="btn-toggle"
      >
        {showInactive ? "Mostrar activos" : "Mostrar desactivados"}
      </button>

      <h2 className="table-title">Lista de Productos</h2>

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
      <div className="pagination">
        <button
          onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
          disabled={currentPage === 1}
        >
          Anterior
        </button>

        <span>
          Página {currentPage} de {totalPages}
        </span>

        <button
          onClick={() =>
            setCurrentPage((prev) => Math.min(prev + 1, totalPages))
          }
          disabled={currentPage === totalPages}
        >
          Siguiente
        </button>
      </div>

      {/* Table */}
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
                  <span className="inventory-product-thumbnail" aria-hidden="true">
                    {/^https?:\/\//i.test(p.imagen_url ?? "") && (
                      <img
                        key={p.imagen_url}
                        src={p.imagen_url}
                        alt=""
                        loading="lazy"
                        onError={(event) => { event.currentTarget.hidden = true; }}
                      />
                    )}
                  </span>
                  <span>
                    {p.descripcion}
                    {p.codigo_de_barras && <small>{p.codigo_de_barras}</small>}
                  </span>
                </div>
              </td>
              <td>{p.precio}</td>
              <td>{formatStock(p)}</td>
              <td>
                {branch.find((s) => s.id === p.sucursal)?.localidad} -{" "}
                {branch.find((s) => s.id === p.sucursal)?.direccion}
              </td>
              <td>
                {category.find((c) => c.id === p.categoria)?.descripcion}
              </td>
              <td>
                <div className="actions">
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
                      >
                        <FaMinus />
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
                      >
                        <FaPlus />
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

      <Link
        to="/dashboard/productos"
        className="fab-button"
        title="Nuevo producto"
      >
        <FaPlus />
      </Link>

      {selectedProduct && (
        <AddStock
          product={selectedProduct}
          onClose={closePopup}
          onSave={saveStock}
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
