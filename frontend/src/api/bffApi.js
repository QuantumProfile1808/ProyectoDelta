import { createApi } from "@reduxjs/toolkit/query/react";
import { apiFetch } from "./client.js";
import { sessionExpired } from "../store/authSlice.js";

function withParams(path, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") query.set(key, value);
  });
  return query.size ? `${path}?${query}` : path;
}

export const bffApi = createApi({
  reducerPath: "bffApi",
  baseQuery: async (args, { signal, dispatch }) => {
    const { url, body, timeout, ...options } = typeof args === "string" ? { url: args } : args;
    const requestSignal = timeout ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : signal;
    try {
      return { data: await apiFetch(url, {
        ...options, signal: requestSignal,
        ...(body !== undefined ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}),
      }) };
    } catch (error) {
      if (error.status === 401) dispatch(sessionExpired());
      return { error: { status: error.status || "FETCH_ERROR", data: error.data, message: error.message } };
    }
  },
  tagTypes: ["Catalog", "Dashboard", "Categories", "Branches", "Shifts"],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: (builder) => ({
    getCatalog: builder.query({
      query: ({ sucursal: branchId, inactivos: inactive } = {}) =>
        withParams("/api/bff/catalogo/", { sucursal: branchId, inactivos: inactive }),
      providesTags: ["Catalog", "Categories"],
    }),
    getDashboard: builder.query({
      query: (branchId) => withParams("/api/bff/dashboard/", { sucursal: branchId }),
      providesTags: ["Dashboard"],
    }),
    getCategories: builder.query({
      query: () => "/api/categoria/",
      providesTags: ["Categories"],
    }),
    getBranches: builder.query({
      query: () => "/api/sucursal/",
      providesTags: ["Branches"],
    }),
    getShifts: builder.query({
      query: ({ sucursal, page, estado }) => withParams("/api/turno/", { sucursal, page, estado }),
      providesTags: ["Shifts"],
    }),
    getShift: builder.query({
      query: (id) => `/api/turno/${id}/`,
      providesTags: ["Shifts"],
    }),
    getCurrentShift: builder.query({
      query: () => "/api/turno/actual/",
      providesTags: ["Shifts"],
    }),
    getCashierSales: builder.query({
      query: ({ page }) => withParams("/api/venta/mi-turno/", { page }),
      providesTags: ["Shifts"],
    }),
    cancelSale: builder.mutation({
      query: ({ id, motivo }) => ({
        url: `/api/venta/${id}/anular/`, method: "POST", body: { motivo }, timeout: 20000,
      }),
      invalidatesTags: ["Catalog", "Dashboard", "Shifts"],
    }),
    openShift: builder.mutation({
      query: (body) => ({ url: "/api/turno/abrir/", method: "POST", body }),
      invalidatesTags: ["Shifts"],
    }),
    closeShift: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/api/turno/${id}/cerrar/`, method: "POST", body }),
      invalidatesTags: ["Shifts"],
    }),
    getAppliedDiscounts: builder.query({
      query: (items) => ({ url: "/api/descuento/aplicar/", method: "POST", body: { items } }),
      providesTags: ["Catalog"],
      keepUnusedDataFor: 0,
    }),
    lookupProductByBarcode: builder.query({
      query: (code) => withParams("/api/producto/buscar-codigo/", { codigo: code }),
    }),
    createProduct: builder.mutation({
      query: (body) => ({ url: "/api/producto/", method: "POST", body }),
      invalidatesTags: ["Catalog", "Dashboard"],
    }),
    updateProduct: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/api/producto/${id}/`, method: "PATCH", body }),
      invalidatesTags: ["Catalog", "Dashboard"],
    }),
    createMovement: builder.mutation({
      query: (body) => ({ url: "/api/movimiento/", method: "POST", body }),
      invalidatesTags: ["Catalog", "Dashboard"],
    }),
    checkout: builder.mutation({
      query: (body) => ({ url: "/api/venta/confirmar/", method: "POST", body, timeout: 20000 }),
      invalidatesTags: (result) => result ? ["Catalog", "Dashboard", "Shifts"] : [],
    }),
    createCategory: builder.mutation({
      query: (body) => ({ url: "/api/categoria/", method: "POST", body }),
      invalidatesTags: ["Categories"],
    }),
    createBranch: builder.mutation({
      query: (body) => ({ url: "/api/sucursal/", method: "POST", body }),
      invalidatesTags: ["Branches"],
    }),
    previewBackup: builder.mutation({
      query: (body) => ({ url: "/api/backup/vista-previa/", method: "POST", body }),
    }),
    importBackup: builder.mutation({
      query: (body) => ({ url: "/api/backup/importar/", method: "POST", body }),
      invalidatesTags: ["Catalog", "Dashboard", "Categories", "Branches", "Shifts"],
    }),
  }),
});

export const {
  useGetCatalogQuery, useGetDashboardQuery, useGetCategoriesQuery, useGetBranchesQuery,
  useCreateProductMutation, useUpdateProductMutation, useCreateMovementMutation,
  useCreateCategoryMutation, useCreateBranchMutation, useImportBackupMutation,
  useGetAppliedDiscountsQuery, useCheckoutMutation, usePreviewBackupMutation,
  useLazyLookupProductByBarcodeQuery,
  useGetShiftsQuery, useGetShiftQuery, useGetCurrentShiftQuery, useOpenShiftMutation, useCloseShiftMutation,
  useLazyGetCurrentShiftQuery,
  useGetCashierSalesQuery, useCancelSaleMutation,
} = bffApi;
