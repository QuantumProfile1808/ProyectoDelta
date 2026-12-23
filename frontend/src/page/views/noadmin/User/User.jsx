import "./User.css";
import { useEffect, useState, useMemo, useRef } from "react";
import { useSelector } from "react-redux";
import { FiChevronLeft, FiChevronRight, FiLogOut, FiMinus, FiPlus, FiRefreshCw, FiSearch, FiShoppingBag, FiShoppingCart } from "react-icons/fi";
import { LuScanBarcode } from "react-icons/lu";
import { useAuth } from "../../../../AuthContext";
import { useCheckoutMutation, useGetCurrentShiftQuery } from "../../../../api/bffApi";
import { getErrorMessage } from "../../../../api/client";
import { downloadBackup } from "../../../../api/backup";
import BackupImport from "../../../../components/BackupImport/BackupImport";
import { formatCurrency } from "../../../../utils/payments";
import { formatStock } from "../../../../utils/stock";
import CartModal from "./components/CartModal";
import ProductPhoto from "./components/ProductPhoto";
import ShiftControl from "./components/ShiftControl";


import { useAppliedDiscounts } from "../../../hooks/useAppliedDiscounts";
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

  const { products: productList, categories, loading, fetching, error, refetch } = useBranchProducts(profile?.sucursal?.id);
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
    if (!activeShiftId || pendingCheckout || showModal) return;
    const nextInput = editingConsumable ? consumableNameInput : scannerInput;
    nextInput.current?.focus();
  }, [activeShiftId, editingConsumable, pendingCheckout, showModal]);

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
    ...selectedProducts.map((item) => {
      const product = productList.find((product) => product.id === item.id);
      const quote = lines.find((line) => line.producto_id === item.id && line.cantidad === item.cantidad);
      // Keep the row and its controls mounted while the server reprices the edited cart.
      return {
        producto_id: item.id, producto_nombre: item.descripcion, cantidad: item.cantidad,
        precio_unitario: item.precio, line_total: null, ...quote,
        imagen_url: product?.imagen_url, medida: product?.medida, stock: product?.stock,
      };
    }),
    ...consumables.map((item) => ({
      consumableId: item.id,
      producto_nombre: item.nombre,
      cantidad: item.cantidad,
      precio_unitario: Number(item.precio_unitario),
      line_total: Number((item.cantidad * Number(item.precio_unitario)).toFixed(2)),
    })),
  ], [selectedProducts, lines, consumables, productList]);

  const grandTotal = cartLines.reduce((sum, line) => sum + (line.line_total ?? 0), 0);
  const cartLineCount = selectedProducts.length + consumables.length;
  const waitingForPrice = pricing || (!pricingError && cartLines.some((line) => line.line_total === null));

  function updateCartQuantity(line, quantity) {
    if (line.consumableId) {
      setConsumables((previous) => quantity === 0
        ? previous.filter((item) => item.id !== line.consumableId)
        : previous.map((item) => item.id === line.consumableId ? { ...item, cantidad: quantity } : item));
      return;
    }
    setCart((previous) => ({ ...previous, [line.producto_id]: quantity ? String(quantity) : "" }));
  }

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
      setSaleMessage(sale.anulada ? `Venta #${sale.id} ya anulada.`
        : `Venta #${sale.id} registrada · ${formatCurrency(sale.total)}`);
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
    if (pendingCheckout || waitingForPrice || pricingError || !cartLines.length) return;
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
    <div className="cashier-page">
      <header className="cashier-header">
        <div className="cashier-header-inner">
          <div className="cashier-heading">
            <span className="cashier-heading-icon" aria-hidden="true"><FiShoppingBag /></span>
            <div>
              <h1>Caja</h1>
              {profile?.sucursal && <p>{profile.sucursal.localidad}</p>}
            </div>
          </div>
          <button
            type="button"
            className="cashier-button"
            onClick={logout}
            disabled={Boolean(pendingCheckout) || showModal}
          >
            <FiLogOut aria-hidden="true" /> Cerrar sesión
          </button>
        </div>
      </header>

      <main className="cashier-main">
        <ShiftControl query={shiftQuery} locked={Boolean(pendingCheckout) || showModal} />
        {showSales && !catalogReady && (
          <section className="cashier-card cashier-loading">
            {loading ? <p role="status">Cargando productos…</p>
              : <div className="cashier-notice cashier-notice--error" role="alert">
                {error}
                <button type="button" className="cashier-button" onClick={refetch}>Reintentar</button>
              </div>}
          </section>
        )}
        {showSales && catalogReady && (
          <section className="cashier-card" aria-labelledby="cashier-products-title">
            <div className="cashier-scan-panel">
              <form className="cashier-scan" onSubmit={handleBarcodeSubmit}>
                <label htmlFor="cashier-barcode">Código de barras</label>
                <div className="cashier-scan-entry">
                  <div className="cashier-icon-field">
                    <LuScanBarcode aria-hidden="true" />
                    <input
                      id="cashier-barcode"
                      ref={scannerInput}
                      type="text"
                      autoComplete="off"
                      autoFocus={!pendingCheckout}
                      maxLength={32}
                      placeholder="Escaneá o escribí el código"
                      value={barcodeInput}
                      disabled={Boolean(pendingCheckout) || editingConsumable}
                      onChange={(event) => setBarcodeInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) handleBarcodeSubmit(event);
                      }}
                    />
                  </div>
                  <button type="submit" className="cashier-button cashier-button--primary"
                    disabled={!barcodeInput.trim() || Boolean(pendingCheckout) || editingConsumable}>
                    Buscar código
                  </button>
                </div>
              </form>
              <button type="button" className="cashier-button" onClick={() => openConsumable()}
                disabled={Boolean(pendingCheckout) || editingConsumable}>
                <FiPlus aria-hidden="true" /> Agregar consumible
              </button>
            </div>

            {backupMessage && <p className="cashier-notice" role="status">{backupMessage}</p>}
            {saleMessage && <p className="cashier-notice cashier-notice--success" role="status">{saleMessage}</p>}
            {saleError && <p className="cashier-notice cashier-notice--error" role="alert">{saleError}</p>}
            {scanMessage && <p className="cashier-notice" role="status">{scanMessage}</p>}
            {pendingCheckout && !showModal && (
              <button type="button" className="cashier-button cashier-button--primary cashier-retry"
                disabled={savingSale} onClick={() => submitCheckout(pendingCheckout)}>
                {savingSale ? "Confirmando venta…" : "Reintentar venta pendiente"}
              </button>
            )}
            {pricingError && <div className="cashier-notice cashier-notice--error" role="alert">
              {pricingError}
              <button type="button" className="cashier-button" onClick={retryPricing}>Reintentar</button>
            </div>}

            {editingConsumable && (
              <form className="cashier-consumable" onSubmit={handleAddConsumable} aria-labelledby="cashier-consumable-title">
                <h3 id="cashier-consumable-title">Agregar consumible</h3>
                <p>Se agrega a esta venta y queda registrado en el historial.</p>
                {consumableDraft.codigo_de_barras && <p>Código {consumableDraft.codigo_de_barras}</p>}
                <div className="cashier-consumable-fields">
                  <label>
                    Nombre
                    <input className="cashier-field"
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
                    <input className="cashier-field"
                      type="number" min="1" max="999999999" step="1" required
                      value={consumableDraft.cantidad}
                      onChange={(event) => setConsumableDraft({ ...consumableDraft, cantidad: event.target.value })}
                    />
                  </label>
                  <label>
                    Precio por unidad
                    <input className="cashier-field"
                      type="number" min="0.01" max="99999999.99" step="0.01" required
                      value={consumableDraft.precio_unitario}
                      onChange={(event) => setConsumableDraft({ ...consumableDraft, precio_unitario: event.target.value })}
                    />
                  </label>
                </div>
                {consumableError && <p className="cashier-notice cashier-notice--error" role="alert">{consumableError}</p>}
                <div className="cashier-consumable-actions">
                  <button type="button" className="cashier-button" onClick={closeConsumable}>Cancelar</button>
                  <button type="submit" className="cashier-button cashier-button--primary" disabled={Boolean(pendingCheckout)}>
                    Agregar al carrito
                  </button>
                </div>
              </form>
            )}

            <div className="cashier-catalog-heading">
              <div>
                <h2 id="cashier-products-title">Productos</h2>
                <p>{filteredProducts.length} {filteredProducts.length === 1 ? "producto" : "productos"}</p>
              </div>
              <div className="cashier-filters">
                <div className="cashier-icon-field">
                  <FiSearch aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Buscar por nombre o código"
                    value={searchTerm}
                    aria-label="Buscar productos"
                    onChange={(event) => { setSearchTerm(event.target.value); setCurrentPage(1); }}
                  />
                </div>
                <select
                  className="cashier-field"
                  value={selectedCategory}
                  aria-label="Filtrar por categoría"
                  onChange={(event) => { setSelectedCategory(event.target.value); setCurrentPage(1); }}
                >
                  <option value="">Todas las categorías</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>{category.descripcion}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cashier-catalog">
              <table className="cashier-table" aria-labelledby="cashier-products-title">
                <thead>
                  <tr>
                    <th scope="col">Producto</th>
                    <th scope="col" className="cashier-detail-column">Precio</th>
                    <th scope="col" className="cashier-detail-column">Stock</th>
                    <th scope="col" className="cashier-category">Categoría</th>
                    <th scope="col" className="cashier-quantity-column">Cantidad</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedProducts.map((product) => {
                    const category = categories.find((item) => item.id === product.categoria);
                    const quantity = cartQuantity(cart[product.id]);
                    const soldOut = Number(product.stock) <= 0;
                    const quantityLocked = Boolean(pendingCheckout) || soldOut;
                    const price = formatCurrency(product.precio);
                    const stockLabel = soldOut ? "Sin stock" : formatStock(product);

                    function decrement() {
                      setCart((previous) => {
                        const current = cartQuantity(previous[product.id]);
                        const next = current > 1 ? String(Number((current - 1).toFixed(3))) : "";
                        return { ...previous, [product.id]: next };
                      });
                    }

                    return (
                      <tr key={product.id} className={quantity > 0 ? "cashier-row-selected" : undefined}>
                        <th scope="row">
                          <div className="cashier-product">
                            <ProductPhoto url={product.es_consumible ? "" : product.imagen_url} />
                            <div className="cashier-product-text">
                              <span>{product.descripcion}</span>
                              <span className="cashier-product-meta">
                                {price} <span className={soldOut ? "cashier-stock-empty" : undefined}>· {stockLabel}</span>
                              </span>
                            </div>
                          </div>
                        </th>
                        <td className="cashier-detail-column cashier-price">{price}</td>
                        <td className="cashier-detail-column">
                          <span className={soldOut ? "cashier-stock-empty" : undefined}>{stockLabel}</span>
                        </td>
                        <td className="cashier-category">{category?.descripcion || "—"}</td>
                        <td className="cashier-quantity-column">
                          <div className="cashier-quantity">
                            <button type="button" className="decrement-btn"
                              aria-label={`Disminuir cantidad de ${product.descripcion}`}
                              onClick={decrement} disabled={quantityLocked || quantity <= 0}>
                              <FiMinus aria-hidden="true" />
                            </button>
                            <input
                              id={`cashier-quantity-${product.id}`}
                              type="text"
                              inputMode={product.medida ? "decimal" : "numeric"}
                              aria-label={`Cantidad de ${product.descripcion}${product.medida ? " en kg" : ""}`}
                              placeholder="0"
                              disabled={quantityLocked}
                              value={cart[product.id] ?? ""}
                              onChange={(event) => handleQtyChange(product, event.target.value)}
                            />
                            <button type="button" className="increment-btn"
                              aria-label={`Aumentar cantidad de ${product.descripcion}`}
                              onClick={() => incrementProduct(product)}
                              disabled={quantityLocked || quantity >= Number(product.stock)}>
                              <FiPlus aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!paginatedProducts.length && (
                    <tr><td className="cashier-empty" colSpan={5}>No se encontraron productos.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="cashier-catalog-footer">
              {paginatedProducts.some((product) => product.imagen_url?.startsWith("https://images.openfoodfacts.org/")) && (
                <a className="cashier-photo-credit" href="https://world.openfoodfacts.org/"
                  target="_blank" rel="noreferrer">Fotos de Open Food Facts</a>
              )}
              {totalPages > 1 && (
                <nav className="cashier-pagination" aria-label="Páginas de productos">
                  <button type="button" className="cashier-button cashier-button--icon" aria-label="Página anterior"
                    onClick={() => setCurrentPage(page - 1)} disabled={page === 1}>
                    <FiChevronLeft aria-hidden="true" />
                  </button>
                  <span>Página {page} de {totalPages}</span>
                  <button type="button" className="cashier-button cashier-button--icon" aria-label="Página siguiente"
                    onClick={() => setCurrentPage(page + 1)} disabled={page === totalPages}>
                    <FiChevronRight aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>
          </section>
        )}
      </main>

      {showSales && catalogReady && (
        <footer className="cashier-footer">
          <div className="cashier-footer-inner">
            <div className="cashier-footer-tools">
              <button type="button" className="cashier-button cashier-button--icon"
                aria-label="Actualizar productos" title="Actualizar productos" onClick={refetch} disabled={fetching}>
                <FiRefreshCw aria-hidden="true" />
              </button>
              {user.is_staff && <>
                <button type="button" className="cashier-button" onClick={exportBackup}>Exportar</button>
                <BackupImport className="cashier-button" disabled={Boolean(pendingCheckout)} onImported={setBackupMessage} />
              </>}
            </div>
            <div className="cashier-payment">
              <div className="cashier-total">
                <span>Total de la venta</span>
                <strong role="status">{waitingForPrice ? "Calculando…" : pricingError ? "—" : formatCurrency(grandTotal)}</strong>
              </div>
              <button
                type="button"
                className="cashier-button cashier-button--primary cashier-cart-button"
                onClick={() => setCheckoutShiftId(activeShiftId)}
                disabled={!activeShiftId || !cartLineCount || waitingForPrice || savingSale || Boolean(pricingError) || Boolean(pendingCheckout) || editingConsumable}
                title={!activeShiftId ? "Abrí un turno para cobrar" : !cartLineCount ? "Carrito vacío" : undefined}
              >
                <FiShoppingCart aria-hidden="true" /> Ver carrito {cartLineCount > 0 && <span className="cashier-cart-count">{cartLineCount}</span>}
              </button>
            </div>
          </div>
        </footer>
      )}

      <CartModal
        isOpen={showModal}
        busy={savingSale}
        pricing={waitingForPrice}
        pricingError={pricingError}
        onRetryPricing={retryPricing}
        onClose={() => setCheckoutShiftId(null)}
        onConfirm={handleConfirmSale}
        lines={cartLines}
        onChangeQuantity={updateCartQuantity}
      />
    </div>
  );
}
