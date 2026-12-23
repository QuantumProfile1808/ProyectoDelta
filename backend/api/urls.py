from django.urls import path, include
import rest_framework.routers as routers

from . import bff
from .backupviews import BackupExportView, BackupImportView
from .views import (
    CategoriaViewSet,
    CheckoutView,
    DescuentoViewSet,
    MovimientoViewSet,
    PerfilViewSet,
    PermisoViewSet,
    ProductoViewSet,
    SucursalViewSet,
    TurnoViewSet,
    UserViewSet,
    VentaViewSet,
    home,
)

router = routers.DefaultRouter()
router.register(r'users', UserViewSet)
router.register(r'perfil', PerfilViewSet)
router.register(r'sucursal', SucursalViewSet)
router.register(r'producto', ProductoViewSet)
router.register(r'categoria', CategoriaViewSet)
router.register(r'permiso', PermisoViewSet)
router.register(r'movimiento', MovimientoViewSet)
router.register(r'descuento', DescuentoViewSet)
router.register(r'turno', TurnoViewSet, basename='turno')
router.register(r'venta', VentaViewSet, basename='venta')


urlpatterns = [
    path('', home, name='home'),  # Si tienes una vista de inicio
    path('', include(router.urls)),  # Incluye las URLs del enrutador en /api/
    path('bff/session/', bff.session, name='bff-session'),
    path('bff/catalogo/', bff.catalog, name='bff-catalogo'),
    path('bff/dashboard/', bff.dashboard, name='bff-dashboard'),
    path('venta/confirmar/', CheckoutView.as_view(), name='checkout'),
    path('backup/exportar/', BackupExportView.as_view(), name='backup-export'),
    path('backup/vista-previa/', BackupImportView.as_view(preview_only=True), name='backup-preview'),
    path('backup/importar/', BackupImportView.as_view(), name='backup-import')
]
