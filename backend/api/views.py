import json
from decimal import Decimal
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Prefetch, Q, Sum
from django.db.models.deletion import ProtectedError
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Categoria, Descuento, Movimiento, Perfil, Permiso, Producto, Sucursal, Turno, Venta
from .permissions import IsStaffOrReadOnly, request_branch_id
from .serializers import (
    AnularVentaSerializer,
    CartPricingSerializer,
    CategoriaSerializer,
    CheckoutSerializer,
    DescuentoSerializer,
    MovimientoSerializer,
    PerfilSerializer,
    PermisoSerializer,
    ProductoSerializer,
    SucursalSerializer,
    TurnoMontoSerializer,
    TurnoSerializer,
    TurnoVentaSerializer,
    UserSerializer,
)
from .services.discounts import calculate_discounts, round_currency



# Create your views here.

def home(request):
    return HttpResponse("Hello, world! This is the API home page.")


class UserViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = User.objects.all()
    serializer_class = UserSerializer


def open_food_facts_product(barcode):
    params = urlencode({
        "fields": "product_name_es,product_name,brands,quantity,selected_images,image_front_small_url",
        "lc": "es",
        "cc": "ar",
    })
    request = Request(
        f"https://world.openfoodfacts.org/api/v3/product/{barcode}?{params}",
        headers={
            "Accept": "application/json",
            "User-Agent": "StockManager/1.0 (https://github.com/QuantumProfile1808/ProyectoDelta)",
        },
    )
    with urlopen(request, timeout=5) as response:
        payload = json.load(response)

    product = payload.get("product") if isinstance(payload, dict) else None
    if not isinstance(product, dict):
        raise ValueError("Open Food Facts did not return a product object.")

    name = (product.get("product_name_es") or product.get("product_name") or "").strip()
    brand = (product.get("brands") or "").split(",")[0].strip()
    quantity = (product.get("quantity") or "").strip()
    description = name
    for detail in (brand, quantity):
        if detail and "".join(detail.casefold().split()) not in "".join(description.casefold().split()):
            description = f"{description} {detail}".strip()

    selected = product.get("selected_images") or {}
    front = selected.get("front") or {}
    small = front.get("small") or {}
    image_url = next((
        url for url in (small.get("es"), product.get("image_front_small_url"), *small.values())
        if isinstance(url, str) and url.startswith("https://") and len(url) <= 500
    ), "")

    return {
        "encontrado": True,
        "descripcion": description[:255],
        "imagen_url": image_url,
    }


class ProductoViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStaffOrReadOnly]
    queryset = Producto.objects.filter(is_active=True)
    serializer_class = ProductoSerializer

    def get_queryset(self):
        queryset = Producto.objects.filter(es_consumible=False)
        if not self.request.user.is_staff:
            queryset = queryset.filter(is_active=True)
        if self.action in ('list', 'stock_alertas'):
            queryset = queryset.filter(is_active=True)
        branch_id = request_branch_id(self.request)
        return queryset.filter(sucursal_id=branch_id) if branch_id else queryset

    @action(detail=False, methods=["get"], url_path="buscar-codigo", permission_classes=[IsAdminUser])
    def buscar_codigo(self, request):
        barcode = request.query_params.get("codigo", "").strip()
        if not barcode or len(barcode) > 32:
            raise ValidationError({"codigo": "Ingresá un código de hasta 32 caracteres."})

        # Internal codes remain usable for local products such as bulk items.
        if not (barcode.isascii() and barcode.isdecimal()):
            return Response({"encontrado": False})

        try:
            return Response(open_food_facts_product(barcode))
        except HTTPError as error:
            if error.code == 404:
                return Response({"encontrado": False})
        except (OSError, ValueError):
            pass
        return Response(
            {"detail": "Open Food Facts no está disponible. Podés cargar el producto manualmente."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    @action(detail=False, methods=['get'], url_path='stock/alertas')
    def stock_alertas(self, request):
        sucursal_id = request.query_params.get("sucursal")

        productos_qs = self.get_queryset()

        if sucursal_id:
            productos_qs = productos_qs.filter(sucursal_id=sucursal_id)

        bajo_unidad = productos_qs.filter(
            medida=False,
            stock__gt=0,
            stock__lt=5
        )

        bajo_kg = productos_qs.filter(
            medida=True,
            stock__gt=0,
            stock__lt=1
        )

        sin_stock = productos_qs.filter(stock=0)

        items_bajo_total = list(bajo_unidad) + list(bajo_kg)

        return Response({
            "sin_stock": sin_stock.count(),
            "bajo_stock": len(items_bajo_total),
            "bajo_stock_unidad": bajo_unidad.count(),
            "bajo_stock_kg": bajo_kg.count(),
            "items_sin_stock": ProductoSerializer(sin_stock, many=True).data,
            "items_bajo_stock": ProductoSerializer(items_bajo_total, many=True).data,
            "items_bajo_stock_unidad": ProductoSerializer(bajo_unidad, many=True).data,
            "items_bajo_stock_kg": ProductoSerializer(bajo_kg, many=True).data,
        })

    @action(detail=False, methods=['get'], url_path='inactivos', permission_classes=[IsAdminUser])
    def productos_inactivos(self, request):
        productos = self.get_queryset().filter(is_active=False)
        serializer = self.get_serializer(productos, many=True)
        return Response(serializer.data)

class SucursalViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStaffOrReadOnly]
    queryset = Sucursal.objects.all()
    serializer_class = SucursalSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        branch_id = request_branch_id(self.request)
        return queryset.filter(pk=branch_id) if branch_id else queryset

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError as error:
            raise ValidationError("La sucursal tiene turnos registrados.") from error

class CategoriaViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStaffOrReadOnly]
    queryset = Categoria.objects.all()
    serializer_class = CategoriaSerializer

class PermisoViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = Permiso.objects.all()
    serializer_class = PermisoSerializer

class PerfilList(generics.ListAPIView):
    permission_classes = [IsAdminUser]
    queryset = Perfil.objects.select_related('user', 'sucursal', 'permiso').all()
    serializer_class = PerfilSerializer

class PerfilViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = Perfil.objects.select_related('user', 'sucursal', 'permiso').all()
    serializer_class = PerfilSerializer

    def get_queryset(self):
        user_id = self.request.query_params.get("user")
        qs = super().get_queryset()
        if user_id:
            qs = qs.filter(user_id=user_id)
        return qs

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        for perfil in response.data:
            user = User.objects.get(id=perfil['user'])
            sucursal = Sucursal.objects.get(id=perfil['sucursal']) if perfil['sucursal'] else None
            permiso = Permiso.objects.get(id=perfil['permiso']) if perfil['permiso'] else None

            perfil['user'] = {
                'id': user.id,
                'username': user.username,
                'email': user.email,
                'first_name': user.first_name,
                'last_name': user.last_name,
                'is_active': user.is_active,
                'is_staff': user.is_staff
            }

            if sucursal:
                perfil['sucursal'] = {
                    'id': sucursal.id,
                    'direccion': sucursal.direccion,
                    'localidad': sucursal.localidad
                }

            if permiso:
                perfil['permiso'] = {
                    'id': permiso.id,
                    'descripcion': permiso.descripcion
                }

        return response

class MovimientoViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStaffOrReadOnly]
    queryset = Movimiento.objects.all()
    serializer_class = MovimientoSerializer

    def get_queryset(self):
        queryset = super().get_queryset().select_related("venta")
        branch_id = request_branch_id(self.request)
        return queryset.filter(producto__sucursal_id=branch_id) if branch_id else queryset

    @action(detail=False, methods=['get'], url_path='ultimos')
    def ultimos_movimientos(self, request):
        sucursal_id = request.query_params.get("sucursal")
        # If no sucursal is provided, only allow global view for staff users
        if not sucursal_id and not request.user.is_staff:
            return Response({"error": "Debe enviar ?sucursal=<id>"}, status=400)

        # allow optional filtering by tipo (entrada/salida). By default include both types.
        tipo = request.query_params.get('tipo')

        movimientos_qs = self.get_queryset()
        if tipo in ('entrada', 'salida', 'anulacion'):
            movimientos_qs = movimientos_qs.filter(tipo_de_movimiento=tipo)

        if sucursal_id:
            movimientos_qs = movimientos_qs.filter(producto__sucursal_id=sucursal_id)

        movimientos = (
            movimientos_qs.select_related("producto", "usuario").order_by('-fecha', '-hora')[:3]
        )

        serializer = self.get_serializer(movimientos, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'], url_path='resumen')
    def resumen(self, request):
        sucursal_id = request.query_params.get("sucursal")
        desde = request.query_params.get("desde")
        hasta = request.query_params.get("hasta")

        # If no sucursal is provided, only allow global view for staff users
        if not sucursal_id and not request.user.is_staff:
            return Response({"error": "Debe enviar ?sucursal="}, status=400)

        queryset = self.get_queryset().filter(tipo_de_movimiento="salida", venta__anulada_en__isnull=True)
        if sucursal_id:
            queryset = queryset.filter(producto__sucursal_id=sucursal_id)

        if desde:
            queryset = queryset.filter(fecha__gte=desde)
        if hasta:
            queryset = queryset.filter(fecha__lte=hasta)

        queryset = queryset.select_related("producto", "usuario")

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        movimientos = serializer.data

        total_ventas = sum(
            item["subtotal"] for item in movimientos
            if item["tipo_de_movimiento"] == "salida" and not item["venta_anulada"]
        )

        movimientos.append({
            'id': None,
            'producto': None,
            'usuario': None,
            'fecha': None,
            'hora': None,
            'tipo_de_movimiento': 'total',
            'metodo_de_pago': None,
            'cantidad': None,
            'descripcion': f'Total de ventas: ${total_ventas:.2f}',
            'subtotal': total_ventas,
        })

        return Response(movimientos)

    @transaction.atomic
    def perform_create(self, serializer):
        producto = get_object_or_404(
            Producto.objects.select_for_update(), pk=serializer.validated_data['producto'].pk, es_consumible=False
        )
        # The movement API accepts floats. Convert through text for decimal stock arithmetic.
        cantidad = Decimal(str(serializer.validated_data['cantidad']))
        tipo = serializer.validated_data.get('tipo_de_movimiento')
        if tipo == "anulacion":
            raise ValidationError("Registrá la reversión desde la venta original.")

        # Paid sales go through checkout so they always reach the shift ledger.
        if tipo == 'salida' and serializer.validated_data.get("metodo_de_pago"):
            raise ValidationError("Registrá las salidas con cobro desde Caja.")
        if not cantidad.is_finite() or not (0 < cantidad < Decimal("10000000000")) or cantidad % Decimal("0.001"):
            raise ValidationError({"cantidad": "Ingresá una cantidad positiva con hasta tres decimales."})
        if not producto.medida and cantidad % 1:
            raise ValidationError({"cantidad": "Los productos por unidad requieren cantidades enteras."})

        if tipo == 'salida':
            if producto.stock is None or cantidad > producto.stock:
                raise ValidationError("No hay suficiente stock para esta venta.")

        if tipo == 'entrada' and producto.stock + cantidad >= Decimal("10000000000"):
            raise ValidationError({"cantidad": "El stock supera el máximo permitido."})

        movimiento = serializer.save(usuario=self.request.user, producto=producto)
        if movimiento.tipo_de_movimiento == 'salida':
            producto.stock -= cantidad
        elif movimiento.tipo_de_movimiento == 'entrada':
            producto.stock += cantidad

        producto.save(update_fields=["stock"])

    def perform_update(self, serializer):
        if serializer.instance.venta_id:
            raise ValidationError("Este movimiento pertenece a una venta registrada.")
        if serializer.validated_data.get("tipo_de_movimiento") == "anulacion":
            raise ValidationError("Registrá la reversión desde la venta original.")
        super().perform_update(serializer)

    def perform_destroy(self, instance):
        if instance.venta_id:
            raise ValidationError("Este movimiento pertenece a una venta registrada.")
        super().perform_destroy(instance)



def cart_products(items, branch_id, *, lock=False):
    """Load and validate the products used by both quotes and checkout."""
    products = Producto.objects.filter(
        pk__in=[item["producto_id"] for item in items], is_active=True, es_consumible=False
    ).order_by("pk")
    if branch_id is not None:
        products = products.filter(sucursal_id=branch_id)
    if lock:
        # Keep the checkout stock valid until the transaction commits.
        products = products.select_for_update()

    products_by_id = {product.pk: product for product in products}
    if len(products_by_id) != len(items):
        raise NotFound("Hay productos no disponibles para este carrito.")
    for item in items:
        product = products_by_id[item["producto_id"]]
        if not product.medida and item["cantidad"] % 1:
            raise ValidationError({"cantidad": "Los productos por unidad requieren cantidades enteras."})
    return products_by_id


def price_cart(items, products):
    discounts = Descuento.objects.filter(activo=True).order_by("pk").prefetch_related("items")
    lines = calculate_discounts(items, products.values(), discounts)
    total = sum((round_currency(line["line_total"]) for line in lines), Decimal("0.00"))
    return lines, total


class DescuentoViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = Descuento.objects.all()
    serializer_class = DescuentoSerializer

    @action(detail=False, methods=["post"], url_path="aplicar", permission_classes=[IsAuthenticated])
    def aplicar_descuentos(self, request):
        cart = CartPricingSerializer(data=request.data)
        cart.is_valid(raise_exception=True)
        items = cart.validated_data["items"]
        branch_id = request_branch_id(request)
        products_by_id = cart_products(items, branch_id)
        lines, total = price_cart(items, products_by_id)
        for line in lines:
            line["producto_nombre"] = products_by_id[line["producto_id"]].descripcion
        return Response({"lineas": lines, "total": float(total)})


class TurnoPagination(PageNumberPagination):
    page_size = 20


def sale_details(sales):
    # The sale detail shows the original items. Reversals appear in movement history.
    items = Movimiento.objects.filter(tipo_de_movimiento="salida").select_related("producto").order_by("pk")
    return sales.select_related("usuario", "anulada_por").prefetch_related(
        Prefetch("movimientos", queryset=items),
    )


class TurnoViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAdminUser]
    serializer_class = TurnoSerializer
    pagination_class = TurnoPagination
    lookup_value_regex = r"\d+"

    def get_queryset(self):
        branch_id = request_branch_id(self.request)
        shifts = Turno.objects.select_related("sucursal", "abierto_por", "cerrado_por")
        if branch_id is not None:
            shifts = shifts.filter(sucursal_id=branch_id)
        if self.action == "list":
            shift_status = self.request.query_params.get("estado")
            if shift_status in ("abierto", "cerrado"):
                shifts = shifts.filter(fecha_fin__isnull=shift_status == "abierto")
            elif shift_status:
                raise ValidationError({"estado": "Elegí abierto o cerrado."})
        # Aggregate sale totals once per payment method, regardless of the number of items in each sale.
        active_sales = Q(ventas__anulada_en__isnull=True)
        payment_totals = {
            f"total_{method}": Sum(
                "ventas__total", filter=active_sales & Q(ventas__metodo_de_pago=method), default=Decimal("0.00"),
            )
            for method, _ in Venta.METODO_PAGO_CHOICES
        }
        return shifts.annotate(
            **payment_totals, total_ventas=Sum("ventas__total", filter=active_sales, default=Decimal("0.00")),
            cantidad_ventas=Count("ventas", filter=active_sales),
        ).order_by("-fecha_inicio", "-pk")

    def retrieve(self, request, *args, **kwargs):
        shift = self.get_object()
        sales = sale_details(shift.ventas.all()).order_by("fecha_hora", "pk")
        return Response({**self.get_serializer(shift).data, "ventas": TurnoVentaSerializer(sales, many=True).data})

    def cashier_branch_id(self, request):
        branch_id = request_branch_id(request)
        if branch_id is None:
            branch_id = Perfil.objects.filter(user=request.user).values_list("sucursal_id", flat=True).first()
        if branch_id is None:
            raise PermissionDenied("Asigná una sucursal al usuario para operar Caja.")
        if not Sucursal.objects.filter(pk=branch_id).exists():
            raise NotFound("La sucursal no existe.")
        return branch_id

    @action(detail=False, methods=["get"], permission_classes=[IsAuthenticated])
    def actual(self, request):
        branch_id = self.cashier_branch_id(request)
        shift = self.get_queryset().filter(sucursal_id=branch_id, fecha_fin__isnull=True).first()
        return Response({"turno": self.get_serializer(shift).data if shift else None})

    @action(detail=False, methods=["post"], permission_classes=[IsAuthenticated])
    def abrir(self, request):
        branch_id = self.cashier_branch_id(request)
        amount = TurnoMontoSerializer(data=request.data)
        amount.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                shift = Turno.objects.create(
                    sucursal_id=branch_id, abierto_por=request.user, efectivo_inicial=amount.validated_data["efectivo"],
                )
                shift = self.get_queryset().get(pk=shift.pk)
        except IntegrityError:
            if not Turno.objects.filter(sucursal_id=branch_id, fecha_fin__isnull=True).exists():
                raise
            return Response({"detail": "Ya hay un turno abierto en esta sucursal."}, status=status.HTTP_409_CONFLICT)
        return Response(self.get_serializer(shift).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def cerrar(self, request, pk=None):
        branch_id = self.cashier_branch_id(request)
        amount = TurnoMontoSerializer(data=request.data)
        amount.is_valid(raise_exception=True)
        with transaction.atomic():
            # Write first to lock the drawer on SQLite and serialize with checkout on other databases.
            updated = Turno.objects.filter(pk=pk, sucursal_id=branch_id, fecha_fin__isnull=True).update(
                fecha_fin=F("fecha_fin"),
            )
            if not updated:
                return Response({"detail": "El turno ya no está abierto en esta sucursal."}, status=status.HTTP_409_CONFLICT)
            shift = self.get_queryset().get(pk=pk)
            shift.fecha_fin = timezone.now()
            shift.cerrado_por = request.user
            shift.efectivo_contado = amount.validated_data["efectivo"]
            shift.efectivo_esperado = shift.efectivo_inicial + round_currency(shift.total_efectivo)
            shift.save(update_fields=["fecha_fin", "cerrado_por", "efectivo_contado", "efectivo_esperado"])
        return Response(self.get_serializer(shift).data)


class VentaViewSet(viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = TurnoVentaSerializer
    pagination_class = TurnoPagination
    lookup_value_regex = r"\d+"

    def get_queryset(self):
        sales = Venta.objects.all()
        branch_id = request_branch_id(self.request)
        if branch_id is not None:
            sales = sales.filter(sucursal_id=branch_id)
        if not self.request.user.is_staff:
            sales = sales.filter(usuario=self.request.user)
        return sales

    @action(detail=False, methods=["get"], url_path="mi-turno")
    def mi_turno(self, request):
        sales = self.get_queryset().filter(
            usuario=request.user, turno__isnull=False, turno__fecha_fin__isnull=True,
        )
        # Staff uses the same assigned drawer when working from the cashier screen.
        if request.user.is_staff:
            branch_id = Perfil.objects.filter(user=request.user).values_list("sucursal_id", flat=True).first()
            sales = sales.filter(sucursal_id=branch_id)
        page = self.paginate_queryset(sale_details(sales).order_by("-fecha_hora", "-pk"))
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        reason = AnularVentaSerializer(data=request.data)
        reason.is_valid(raise_exception=True)
        sales = self.get_queryset().filter(pk=pk)

        with transaction.atomic():
            # Lock the sale with the first write, including on SQLite. Retries cannot restore stock twice.
            if not sales.update(anulada_en=F("anulada_en")):
                raise NotFound("No se encontró la venta.")
            sale = sales.get()
            if sale.anulada_en is None:
                self.reverse_sale(sale, reason.validated_data["motivo"])
            return Response(self.get_serializer(sale_details(sales).get()).data)

    def reverse_sale(self, sale, reason):
        if sale.turno_id is None:
            raise ValidationError("La venta se registró sin turno.")

        items = list(sale.movimientos.filter(tipo_de_movimiento="salida").order_by("pk"))
        expected_lines = len(sale.solicitud.get("items", [])) + len(sale.solicitud.get("consumibles", []))
        if not items or len(items) != expected_lines:
            raise ValidationError("Faltan movimientos de la venta original.")

        # Lock products in the same order as checkout, then lock the shared drawer before checking its status.
        products = {
            product.pk: product for product in Producto.objects.select_for_update().filter(
                pk__in=[item.producto_id for item in items],
            ).order_by("pk")
        }
        shift = Turno.objects.select_for_update().get(pk=sale.turno_id)
        if shift.fecha_fin is not None:
            raise ValidationError("Solo se puede anular una venta de un turno abierto.")

        cancelled_at = timezone.localtime()
        reversals = []
        restocked = {}
        for item in items:
            product = products[item.producto_id]
            if not product.es_consumible:
                if product.sucursal_id != shift.sucursal_id:
                    raise ValidationError("Un producto de la venta cambió de sucursal.")
                product.stock += Decimal(str(item.cantidad))
                if product.stock >= Decimal("10000000000"):
                    raise ValidationError("La reposición supera el stock máximo permitido.")
                restocked[product.pk] = product

            reversals.append(Movimiento(
                producto=product, usuario=self.request.user, venta=sale,
                fecha=cancelled_at.date(), hora=cancelled_at.time(),
                tipo_de_movimiento="anulacion", metodo_de_pago=sale.metodo_de_pago,
                cantidad=item.cantidad, total=-item.total, precio_venta=item.precio_venta,
                descripcion=f"Anulación de venta #{sale.pk} · {reason}",
            ))

        Producto.objects.bulk_update(restocked.values(), ["stock"])
        Movimiento.objects.bulk_create(reversals)
        sale.anulada_en = cancelled_at
        sale.anulada_por = self.request.user
        sale.motivo_anulacion = reason
        sale.save(update_fields=["anulada_en", "anulada_por", "motivo_anulacion"])


class CheckoutView(APIView):
    """Save the sale, its movements, and the stock changes in one transaction."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        # Sort the items so a retry can send the same cart in a different order.
        items = sorted(data["items"], key=lambda item: item["producto_id"])
        consumables = data["consumibles"]
        submission = {
            "items": [
                {"producto_id": item["producto_id"], "cantidad": str(item["cantidad"])}
                for item in items
            ],
            "total_esperado": str(data["total_esperado"]),
        }
        # Preserve the request record of an existing sale when there are no one-off items.
        if consumables:
            submission["consumibles"] = [
                {**item, "precio_unitario": str(item["precio_unitario"])}
                for item in consumables
            ]
        if "turno_id" in data:
            submission["turno_id"] = data["turno_id"]

        try:
            with transaction.atomic():
                # Claim the key before reading stock. On SQLite this starts the write lock.
                sale = Venta.objects.create(
                    clave=data["clave"],
                    usuario=request.user,
                    metodo_de_pago=data["metodo_de_pago"],
                    solicitud=submission,
                )
                branch_id = request_branch_id(request)
                products = cart_products(items, branch_id, lock=True)
                branch_ids = {product.sucursal_id for product in products.values()}
                if len(branch_ids) > 1:
                    raise ValidationError("Una venta solo puede incluir productos de una misma sucursal.")

                if products:
                    branch_id = branch_ids.pop()
                if consumables:
                    if branch_id is None and not products:
                        branch_id = Perfil.objects.filter(user=request.user).values_list("sucursal_id", flat=True).first()
                    if not branch_id or not Sucursal.objects.filter(pk=branch_id).exists():
                        raise ValidationError("Se necesita una sucursal para registrar consumibles.")

                # Claim the sale key first so a retry can still succeed after its shift closes.
                shifts = Turno.objects.select_for_update().filter(sucursal_id=branch_id, fecha_fin__isnull=True)
                if "turno_id" in data:
                    shifts = shifts.filter(pk=data["turno_id"])
                shift = shifts.first()
                if shift is None:
                    raise ValidationError("El turno de Caja cambió o está cerrado. Revisá el turno antes de cobrar.")
                sale.turno = shift
                sale.fecha_hora = timezone.now()

                for item in items:
                    product = products[item["producto_id"]]
                    if product.stock < item["cantidad"]:
                        raise ValidationError(f"No hay suficiente stock de {product.descripcion}.")

                # Reprice the cart on the server and check the total shown at checkout.
                lines, total = price_cart(items, products) if items else ([], Decimal("0.00"))
                consumable_totals = [item["cantidad"] * item["precio_unitario"] for item in consumables]
                total += sum(consumable_totals, Decimal("0.00"))
                if total != data["total_esperado"]:
                    raise ValidationError("El total cambió. Revisá el carrito antes de confirmar la venta.")
                line_totals = [round_currency(line["line_total"]) for line in lines] + consumable_totals
                if any(abs(line_total) >= Decimal("100000000") for line_total in line_totals):
                    raise ValidationError("El importe de un producto supera el máximo permitido por venta.")

                sold_at = timezone.localtime(sale.fecha_hora)
                movement_fields = {
                    "venta": sale,
                    "usuario": request.user,
                    "fecha": sold_at.date(),
                    "hora": sold_at.time(),
                    "tipo_de_movimiento": "salida",
                    "metodo_de_pago": sale.metodo_de_pago,
                }
                movements = []
                # Store the price and promotion used at the time of each sale.
                for item, line in zip(items, lines, strict=True):
                    product = products[item["producto_id"]]
                    product.stock -= item["cantidad"]
                    promotion = line["promocion"]
                    movements.append(Movimiento(
                        **movement_fields,
                        producto=product,
                        cantidad=item["cantidad"],
                        descripcion=f"Venta #{sale.pk} · {product.descripcion}",
                        total=round_currency(line["line_total"]),
                        precio_venta=round_currency(line["precio_unitario"]),
                        promocion_venta=(
                            {**promotion, "monto_por_unidad": line["descuento_unitario"]}
                            if promotion else None
                        ),
                    ))

                # Keep each one-off item for history without altering catalog stock.
                for item, line_total in zip(consumables, consumable_totals, strict=True):
                    product = Producto.objects.create(
                        descripcion=item["nombre"],
                        codigo_de_barras=item["codigo_de_barras"],
                        precio=item["precio_unitario"],
                        sucursal_id=branch_id,
                        is_active=False,
                        es_consumible=True,
                    )
                    movements.append(Movimiento(
                        **movement_fields,
                        producto=product,
                        cantidad=item["cantidad"],
                        descripcion=f"Venta #{sale.pk} · Consumible: {product.descripcion}",
                        total=line_total,
                        precio_venta=item["precio_unitario"],
                    ))

                Producto.objects.bulk_update(products.values(), ["stock"])
                Movimiento.objects.bulk_create(movements)
                sale.sucursal_id = branch_id
                sale.total = total
                sale.save(update_fields=["sucursal", "total", "turno", "fecha_hora"])
        except IntegrityError:
            # Look up the original sale after the failed transaction has rolled back.
            sale = Venta.objects.filter(clave=data["clave"]).first()
            if sale is None:
                raise
            if (
                sale.usuario_id != request.user.pk
                or sale.metodo_de_pago != data["metodo_de_pago"]
                or sale.solicitud != submission
            ):
                return Response(
                    {"detail": "La clave de venta corresponde a otra operación."},
                    status=status.HTTP_409_CONFLICT,
                )
            result = {"id": sale.pk, "total": str(sale.total)}
            if sale.anulada_en is not None:
                result["anulada"] = True
            return Response(result)

        return Response({"id": sale.pk, "total": str(sale.total)}, status=status.HTTP_201_CREATED)


