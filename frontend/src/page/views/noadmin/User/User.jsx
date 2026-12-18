import "./User.css";
import { useEffect, useState, useMemo, useRef } from "react";
import { useSelector } from "react-redux";
import { useAuth } from "../../../../AuthContext";
import { useCheckoutMutation, useGetCurrentShiftQuery } from "../../../../api/bffApi";
import { getErrorMessage } from "../../../../api/client";
import { downloadBackup } from "../../../../api/backup";
import BackupImport from "../../../../components/BackupImport/BackupImport";
import { formatStock } from "../../../../utils/stock";
import CartModal from "./components/CartModal";
import ShiftControl from "./components/ShiftControl";


import { useAppliedDiscounts } from "../../../hooks/useAppliedDiscounts";
import Header from "../../../../components/Header";
import useBranchProducts from "../../../hooks/useBranchProducts";
import { useProfile } from "../../../hooks/useProfile";

const EMPTY_CONSUMABLE = { nombre: "", cantidad: "1", precio_unitario: "", codigo_de_barras: "" };

function cartQuantity(value) {
  return Number(String(value ?? "").replace(",", ".")) || 0;
}

export default function User() {
  const user = useSelector((state) => state.auth.user);
  const { logout } = useAuth();
  const profile = useProfile();

  const { products: productList, categories: categories, loading, error, refetch } = useBranchProducts(profile?.sucursal?.id);
  const [checkout, { isLoading: savingSale }] = useCheckoutMutation();
  const shiftQuery = useGetCurrentShiftQuery(undefined, { pollingInterval: 15000, skipPollingIfUnfocused: true });
  const activeShiftId = shiftQuery.data?.turno?.id;
  const salePending = useRef(false);
  const pendingStorageKey = `stockmanager.pendingCheckout.${user.id}`;
  const [pendingCheckout, setPendingCheckout] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(pendingStorageKey));
    } catch {
      return null;
    }
  });
  const [saleMessage, setSaleMessage] = useState("");
  const [saleError, setSaleError] = useState("");

  const [cart, setCart] = useState({});
  const [barcodeInput, setBarcodeInput] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [scannedWeight, setScannedWeight] = useState(null);
  const [consumables, setConsumables] = useState([]);
  const [consumableDraft, setConsumableDraft] = useState(null);
  const [consumableError, setConsumableError] = useState("");
  const scannerInput = useRef(null);
  const consumableNameInput = useRef(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [checkoutShiftId, setCheckoutShiftId] = useState(null);
  const showModal = checkoutShiftId !== null;
  const [selectedCategory, setSelectedCategory] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [backupMessage, setBackupMessage] = useState("");
  const editingConsumable = consumableDraft !== null;
  // A pending sale can be retried even if another cashier has closed its shift.
  const showSales = Boolean(activeShiftId || pendingCheckout || showModal);
  const catalogReady = (!loading && !error) || Boolean(pendingCheckout);

  useEffect(() => {
    if (!activeShiftId || pendingCheckout) return;
    const nextInput = editingConsumable ? consumableNameInput : scannerInput;
    nextInput.current?.focus();
  }, [activeShiftId, editingConsumable, pendingCheckout]);

  useEffect(() => {
    if (scannedWeight) document.getElementById(`cashier-quantity-${scannedWeight.id}`)?.focus();
  }, [scannedWeight]);

  async function exportBackup() {
    try {
      await downloadBackup();
    } catch (error) {
      setBackupMessage(getErrorMessage(error));
    }
  }

  function handleQtyChange(product, value) {
    const normalized = value.replace(",", ".");
    const format = product.medida ? /^\d*\.?\d{0,3}$/ : /^\d*$/;
    if (!format.test(normalized)) return;
    const limited = Number(normalized) > Number(product.stock) ? String(product.stock) : value;
    setCart((previous) => ({ ...previous, [product.id]: limited }));
  }

  function incrementProduct(product) {
    setCart((previous) => {
      const current = cartQuantity(previous[product.id]);
      const next = Math.min(Number((current + 1).toFixed(3)), Number(product.stock));
      return { ...previous, [product.id]: String(next) };
    });
  }

  function openConsumable(barcode = "") {
    setConsumableError("");
    setConsumableDraft({ ...EMPTY_CONSUMABLE, codigo_de_barras: barcode });
  }

  function closeConsumable() {
    setConsumableDraft(null);
  }

  function handleBarcodeSubmit(event) {
    event.preventDefault();
    const barcode = barcodeInput.trim();
    if (!barcode || pendingCheckout || editingConsumable) return;

    const matches = productList.filter((product) => product.codigo_de_barras?.trim() === barcode);
    setBarcodeInput("");
    if (!matches.length) {
      setScanMessage("Código sin producto en el catálogo. Podés agregarlo como consumible.");
      openConsumable(barcode);
      return;
    }
    if (matches.length > 1) {
      setSearchTerm(barcode);
      setSelectedCategory("");
      setCurrentPage(1);
      setScanMessage("Hay varios productos con ese código. Elegí la cantidad en la fila correspondiente.");
      return;
    }

    const [product] = matches;
    if (cartQuantity(cart[product.id]) >= Number(product.stock)) {
      setScanMessage(`Stock insuficiente para agregar ${product.descripcion}.`);
      return;
    }
    if (product.medida) {
      // A barcode identifies a weighed product. The cashier enters the measured weight.
      setSearchTerm("");
      setSelectedCategory("");
      setCurrentPage(Math.floor(productList.indexOf(product) / itemsPerPage) + 1);
      setScannedWeight({ id: product.id });
      setScanMessage(`Ingresá el peso en kg de ${product.descripcion}.`);
      return;
    }

    incrementProduct(product);
    setScanMessage(`Se agregó una unidad de ${product.descripcion}.`);
  }

  function handleAddConsumable(event) {
    event.preventDefault();
    if (pendingCheckout || !consumableDraft) return;
    const name = consumableDraft.nombre.trim();
    const quantity = Number(consumableDraft.cantidad);
    const price = Number(consumableDraft.precio_unitario);
    if (!name || !Number.isInteger(quantity) || quantity < 1 || price < 0.01 || !Number.isFinite(price)) {
      setConsumableError("Ingresá un nombre, una cantidad entera y un precio mayor a cero.");
      return;
    }
    if (quantity * price >= 100000000) {
      setConsumableError("El importe supera el máximo permitido por producto.");
      return;
    }
    const item = {
      id: crypto.randomUUID(),
      nombre: name,
      cantidad: quantity,
      precio_unitario: price.toFixed(2),
      codigo_de_barras: consumableDraft.codigo_de_barras,
    };
    setConsumables((previous) => [...previous, item]);
    setScanMessage(`Se agregó ${name} como consumible.`);
    closeConsumable();
  }

  const selectedProducts = useMemo(() => {
    return Object.entries(cart)
      .map(([id, qty]) => [id, Number(String(qty).replace(",", "."))])
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const product = productList.find((p) => p.id === parseInt(id));
        if (!product) return null;
        return {
          id: product.id,
          descripcion: product.descripcion,
          precio: Number(product.precio),
          cantidad: qty,
        };
      })
      .filter(Boolean);
  }, [cart, productList]);

  // Keep the discount hook at the component top level.
  const { lines, loading: pricing, error: pricingError, refetch: retryPricing } = useAppliedDiscounts(selectedProducts);

  const cartLines = useMemo(() => [
    ...lines,
    ...consumables.map((item) => ({
      consumableId: item.id,
      producto_nombre: item.nombre,
      cantidad: item.cantidad,
      precio_unitario: Number(item.precio_unitario),
      line_total: Number((item.cantidad * Number(item.precio_unitario)).toFixed(2)),
    })),
  ], [lines, consumables]);

  const grandTotal = cartLines.reduce((sum, line) => sum + line.line_total, 0);
  const totalItems = cartLines.reduce((sum, line) => sum + line.cantidad, 0);

  const hasCartProducts = selectedProducts.length > 0 || consumables.length > 0;

  const filteredProducts = productList.filter((p) => {
    const term = searchTerm.toLowerCase();
    const desc = p.descripcion?.toLowerCase() || "";
    const categoryDescription =
      categories.find((c) => c.id === p.categoria)?.descripcion.toLowerCase() ||
      "";
    const matchesText = desc.includes(term) || categoryDescription.includes(term)
      || p.codigo_de_barras?.toLowerCase().includes(term);
    const matchesCategory =
      !selectedCategory || p.categoria === parseInt(selectedCategory);
    return matchesText && matchesCategory;
  });

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const indexOfLastItem = page * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const paginatedProducts = filteredProducts.slice(
    indexOfFirstItem,
    indexOfLastItem
  );

  async function submitCheckout(submission) {
    if (salePending.current) return;
    salePending.current = true;
    setSaleError("");
    setSaleMessage("");
    try {
      // Save the key before sending so a lost response can be retried after a reload.
      sessionStorage.setItem(pendingStorageKey, JSON.stringify(submission));
    } catch {
      salePending.current = false;
      setCheckoutShiftId(null);
      setSaleError("No se pudo guardar la operación pendiente en esta sesión.");
      return;
    }
    setPendingCheckout(submission);

    try {
      const sale = await checkout(submission).unwrap();
      sessionStorage.removeItem(pendingStorageKey);
      setPendingCheckout(null);
      setCart({});
      setConsumables([]);
      setScanMessage("");
      setSaleMessage(`Venta #${sale.id} registrada · $${Number(sale.total).toFixed(2)}`);
    } catch (error) {
      if ([400, 403, 404, 409].includes(error.status)) {
        sessionStorage.removeItem(pendingStorageKey);
        setPendingCheckout(null);
        setCart(Object.fromEntries(submission.items.map((item) => [item.producto_id, String(item.cantidad)])));
        setConsumables((submission.consumibles ?? []).map((item) => ({ ...item, id: crypto.randomUUID() })));
        setSaleError(getErrorMessage(error));
        refetch();
        shiftQuery.refetch();
        if (selectedProducts.length) retryPricing();
      } else {
        setSaleError("La venta sigue pendiente de confirmación. Reintentá la misma operación.");
      }
    } finally {
      salePending.current = false;
      setCheckoutShiftId(null);
    }
  }

  function handleConfirmSale({ paymentMethod }) {
    if (pendingCheckout || pricing || pricingError || !cartLines.length) return;
    // Keep the cart tied to the shift shown when checkout was opened.
    if (checkoutShiftId !== activeShiftId) {
      setCheckoutShiftId(null);
      setSaleError("El turno cambió. Volvé a abrir el carrito antes de cobrar.");
      return;
    }
    submitCheckout({
      clave: crypto.randomUUID(),
      turno_id: checkoutShiftId,
      items: lines.map((line) => ({ producto_id: line.producto_id, cantidad: line.cantidad })),
      consumibles: consumables.map(({ nombre, cantidad, precio_unitario, codigo_de_barras }) => ({
        nombre, cantidad, precio_unitario, codigo_de_barras,
      })),
      metodo_de_pago: paymentMethod,
      total_esperado: grandTotal.toFixed(2),
    });
  }

  return (
    <div className="user-container">
      <Header onExit={logout} exitDisabled={Boolean(pendingCheckout) || showModal} />
      <ShiftControl query={shiftQuery} locked={Boolean(pendingCheckout) || showModal} />
      {showSales && !catalogReady && (
        <div className="user-card">
          {loading ? <p role="status">Cargando productos…</p>
            : <div role="alert">{error} <button type="button" onClick={refetch}>Reintentar</button></div>}
        </div>
      )}
      {showSales && catalogReady && <div className="user-card">
        {backupMessage && <p role="status">{backupMessage}</p>}
        {saleMessage && <p role="status">{saleMessage}</p>}
        {saleError && <p role="alert">{saleError}</p>}
        {pendingCheckout && !showModal && (
          <button type="button" disabled={savingSale} onClick={() => submitCheckout(pendingCheckout)}>
            {savingSale ? "Confirmando venta…" : "Reintentar venta pendiente"}
          </button>
        )}
        {pricing && <p role="status">Calculando descuentos...</p>}
        {pricingError && <p role="alert">{pricingError} <button onClick={retryPricing}>Reintentar</button></p>}
        <div className="cashier-tools">
          <form className="cashier-scan" onSubmit={handleBarcodeSubmit}>
            <label htmlFor="cashier-barcode">Código de barras</label>
            <input
              id="cashier-barcode"
              ref={scannerInput}
              type="text"
              autoComplete="off"
              autoFocus={!pendingCheckout}
              maxLength={32}
              value={barcodeInput}
              disabled={Boolean(pendingCheckout) || editingConsumable}
              onChange={(event) => setBarcodeInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) handleBarcodeSubmit(event);
              }}
            />
            <button type="submit" disabled={!barcodeInput.trim() || Boolean(pendingCheckout) || editingConsumable}>
              Buscar código
            </button>
          </form>
          <button type="button" onClick={() => openConsumable()} disabled={Boolean(pendingCheckout) || editingConsumable}>
            Agregar consumible
          </button>
        </div>
        {scanMessage && <p className="cashier-scan-message" role="status">{scanMessage}</p>}
        {editingConsumable && (
          <form className="cashier-consumable" onSubmit={handleAddConsumable} aria-labelledby="cashier-consumable-title">
            <h2 id="cashier-consumable-title">Consumible</h2>
            <p>Se agrega a esta venta y queda registrado en el historial.</p>
            {consumableDraft.codigo_de_barras && <p>Código {consumableDraft.codigo_de_barras}</p>}
            <div className="cashier-consumable-fields">
              <label>
                Nombre
                <input
                  ref={consumableNameInput}
                  required
                  maxLength={255}
                  placeholder="Ej. Maní en bolsita"
                  value={consumableDraft.nombre}
                  onChange={(event) => setConsumableDraft({ ...consumableDraft, nombre: event.target.value })}
                />
              </label>
              <label>
                Cantidad
                <input
                  type="number" min="1" max="999999999" step="1" required
                  value={consumableDraft.cantidad}
                  onChange={(event) => setConsumableDraft({ ...consumableDraft, cantidad: event.target.value })}
                />
              </label>
              <label>
                Precio por unidad
                <input
                  type="number" min="0.01" max="99999999.99" step="0.01" required
                  value={consumableDraft.precio_unitario}
                  onChange={(event) => setConsumableDraft({ ...consumableDraft, precio_unitario: event.target.value })}
                />
              </label>
            </div>
            {consumableError && <p role="alert">{consumableError}</p>}
            <div className="cashier-consumable-actions">
              <button type="button" onClick={closeConsumable}>Cancelar</button>
              <button type="submit" disabled={Boolean(pendingCheckout)}>Agregar al carrito</button>
            </div>
          </form>
        )}
        <div className="search-container cashier-search">
          <input
            type="text"
            placeholder="Buscar…"
            value={searchTerm}
            aria-label="Buscar productos"
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
          />
          <select
            className="search-select"
            value={selectedCategory}
            aria-label="Filtrar por categoría"
            onChange={(e) => { setSelectedCategory(e.target.value); setCurrentPage(1); }}
          >
            <option value="">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.descripcion}
              </option>
            ))}
          </select>
        </div>

        <div className="cashier-catalog">
        <table className="history-table cashier-table">
          <thead className="history-table-encabezado">
            <tr className="history-row-encabezado">
              <th scope="col" className="history-column">Producto</th>
              <th scope="col" className="history-column">Precio</th>
              <th scope="col" className="history-column">Stock</th>
              <th scope="col" className="history-column cashier-category">Categoría</th>
              <th scope="col" className="history-column">Cantidad</th>
            </tr>
          </thead>
          <tbody className="history-table-cuerpo">
            {paginatedProducts.map((p) => {
              const categoryObject = categories.find((c) => c.id === p.categoria);

              const handleDecrement = () => {
                setCart((prev) => {
                  const current = cartQuantity(prev[p.id]);
                  const next = current > 1 ? String(Number((current - 1).toFixed(3))) : "";
                  return { ...prev, [p.id]: next };
                });
              };

              return (
                <tr
                  key={p.id}
                  className={cart[p.id] ? "history-row" : ""}
                >
                  <td className="history-cell">
                    <div className="cashier-product">
                      <span className="cashier-product-photo" aria-hidden="true">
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
                      <span>{p.descripcion}</span>
                    </div>
                  </td>
                  <td className="history-cell">${p.precio}</td>
                  <td className="history-cell">{formatStock(p)}</td>
                  <td className="history-cell cashier-category">
                    {categoryObject ? categoryObject.descripcion : "—"}
                  </td>
                  <td className="history-cell">
                    <div className="qty-controls">
                      <button
                        className="decrement-btn"
                        onClick={handleDecrement}
                        disabled={Boolean(pendingCheckout) || p.stock <= 0 || !cart[p.id]}
                      >
                        -
                      </button>

                      <input
                        id={`cashier-quantity-${p.id}`}
                        type="text"
                        inputMode={p.medida ? "decimal" : "numeric"}
                        aria-label={`Cantidad de ${p.descripcion}${p.medida ? " en kg" : ""}`}
                        disabled={Boolean(pendingCheckout) || p.stock <= 0}
                        value={cart[p.id] ?? ""}
                        onChange={(e) => handleQtyChange(p, e.target.value)}
                      />

                      <button
                        className="increment-btn"
                        onClick={() => incrementProduct(p)}
                        disabled={Boolean(pendingCheckout) || p.stock <= 0}
                      >
                        +
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!paginatedProducts.length && (
              <tr><td className="history-cell" colSpan={5}>No se encontraron productos.</td></tr>
            )}
          </tbody>
        </table>
        </div>
        {paginatedProducts.some((product) => product.imagen_url?.startsWith("https://images.openfoodfacts.org/")) && (
          <a className="cashier-photo-credit" href="https://world.openfoodfacts.org/"
             target="_blank" rel="noreferrer">Fotos de Open Food Facts</a>
        )}

        <div className="pagination">
          <button
            onClick={() => setCurrentPage(Math.max(page - 1, 1))}
            disabled={page === 1}
          >
            Anterior
          </button>
          <span>
            Página {page} de {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage(Math.min(page + 1, totalPages))}
            disabled={page === totalPages}
          >
            Siguiente
          </button>
        </div>

        <CartModal
          isOpen={showModal}
          busy={savingSale || pricing || Boolean(pricingError)}
          onClose={() => {
            setCheckoutShiftId(null);
            scannerInput.current?.focus();
          }}
          onConfirm={handleConfirmSale}
          lines={cartLines}
          onRemoveConsumable={(id) => setConsumables((previous) => previous.filter((item) => item.id !== id))}
        />

        <footer className="user-footer">
          <div className="footer-summary">
            <span>Total: ${grandTotal.toFixed(2)}</span>
          </div>
          <div className="footer-buttons">
            <button
              className="refresh-btn"
              onClick={refetch}
            >
              ⟳
            </button>
            {user.is_staff && <div className="backup-buttons">
              <button className="export-btn" onClick={exportBackup}>
                Exportar
              </button>
              <BackupImport className="import-btn" disabled={Boolean(pendingCheckout)} onImported={setBackupMessage} />
            </div>}
            <button
              className="cart-btn-footer"
              onClick={() => setCheckoutShiftId(activeShiftId)}
              disabled={!activeShiftId || !hasCartProducts || pricing || savingSale || Boolean(pricingError) || Boolean(pendingCheckout) || editingConsumable}
              title={!activeShiftId ? "Abrí un turno para cobrar" : !hasCartProducts ? "Carrito vacío" : "Abrir carrito"}
            >
              🛒 Ver Carrito {totalItems > 0 ? `(${totalItems})` : ""}
            </button>
          </div>
        </footer>
      </div>}
    </div>
  );
}
