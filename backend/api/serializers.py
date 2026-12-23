from djoser.serializers import UserSerializer as BaseUserSerializer
from .models import Perfil, Sucursal, Permiso, Categoria, Producto, Movimiento, Descuento, ProductoDescuento, Turno, Venta
from django.contrib.auth.models import User
from rest_framework import serializers
from decimal import Decimal

# --- Usuarios y perfiles ---

class CustomUserSerializer(BaseUserSerializer):
    class Meta(BaseUserSerializer.Meta):
        model = User
        fields = BaseUserSerializer.Meta.fields + ('is_staff', 'is_superuser')
        read_only_fields = BaseUserSerializer.Meta.read_only_fields + ('is_staff', 'is_superuser')

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'password', 'first_name', 'last_name', 'is_staff', 'is_active']
        extra_kwargs = {'password': {'write_only': True}}

    def create(self, validated_data):
        is_staff = validated_data.pop('is_staff', False)
        user = User.objects.create_user(**validated_data)
        user.is_staff = is_staff
        user.save()
        return user

class PerfilSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())
    sucursal = serializers.PrimaryKeyRelatedField(queryset=Sucursal.objects.all(), allow_null=True)
    permiso = serializers.PrimaryKeyRelatedField(queryset=Permiso.objects.all(), allow_null=True)

    class Meta:
        model = Perfil
        fields = ['id', 'user', 'sucursal', 'permiso', 'dni']

# --- Entidades básicas ---

class SucursalSerializer(serializers.ModelSerializer):
    class Meta:
        model = Sucursal
        fields = '__all__'

class PermisoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permiso
        fields = '__all__'

class CategoriaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Categoria
        fields = '__all__'

class ProductoSerializer(serializers.ModelSerializer):
    sucursal = serializers.PrimaryKeyRelatedField(queryset=Sucursal.objects.all())
    categoria = serializers.PrimaryKeyRelatedField(queryset=Categoria.objects.all())
    stock = serializers.DecimalField(
        max_digits=13, decimal_places=3, min_value=Decimal("0"), required=False, coerce_to_string=False
    )

    class Meta:
        model = Producto
        fields = '__all__'
        read_only_fields = ['es_consumible']

    def validate(self, attrs):
        if "stock" in attrs or "medida" in attrs:
            stock = attrs.get("stock", getattr(self.instance, "stock", 0))
            measured = attrs.get("medida", getattr(self.instance, "medida", False))
            if not measured and stock % 1:
                raise serializers.ValidationError({"stock": "Los productos por unidad requieren un stock entero."})
        return attrs

# --- Movimiento con descuentos aplicados ---

class MovimientoSerializer(serializers.ModelSerializer):
    subtotal = serializers.SerializerMethodField()
    producto_nombre = serializers.SerializerMethodField()
    precio_unitario = serializers.SerializerMethodField()
    usuario_nombre = serializers.SerializerMethodField()
    sucursal = serializers.SerializerMethodField()
    descuentos_aplicados = serializers.SerializerMethodField()
    es_consumible = serializers.BooleanField(source="producto.es_consumible", read_only=True)
    codigo_de_barras = serializers.CharField(source="producto.codigo_de_barras", read_only=True)
    venta_anulada = serializers.SerializerMethodField()
    total = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)

    class Meta:
        model = Movimiento
        fields = [
            'id', 'producto', 'producto_nombre', 'precio_unitario',
            'usuario', 'usuario_nombre', 'fecha', 'hora',
            'tipo_de_movimiento', 'metodo_de_pago', 'cantidad',
            'descripcion', 'subtotal', 'descuentos_aplicados', 'total', 'sucursal', 'venta',
            'es_consumible', 'codigo_de_barras', 'venta_anulada'
        ]
        read_only_fields = ['venta']
        extra_kwargs = {
            "total": {"write_only": True}
        }

    def get_producto_nombre(self, obj):
        return str(obj.producto) if obj.producto else None

    def get_precio_unitario(self, obj):
        if obj.precio_venta is not None:
            return obj.precio_venta
        return obj.producto.precio if obj.producto and obj.producto.precio else 0

    def get_usuario_nombre(self, obj):
        if obj.usuario:
            return obj.usuario.get_full_name() or obj.usuario.username
        return None

    def get_subtotal(self, obj):
        return float(obj.total or 0)

    def get_venta_anulada(self, obj):
        return bool(obj.venta_id and obj.venta.anulada_en)

    def get_sucursal(self, obj):
        if not obj.producto or not obj.producto.sucursal:
            return None
        suc = obj.producto.sucursal
        return {
            'id': suc.id,
            'direccion': suc.direccion,
            'localidad': suc.localidad,
        }

    def get_descuentos_aplicados(self, obj):
        if obj.precio_venta is not None:
            return obj.promocion_venta
        if not obj.producto:
            return None

        active_discounts = getattr(obj.producto, "bff_active_discounts", None)
        if active_discounts is not None:
            descuento = active_discounts[0] if active_discounts else None
        else:
            descuento = obj.producto.descuentos.filter(activo=True).first()
        if not descuento:
            return None

        tipo = descuento.tipo
        nombre = descuento.nombre
        precio = Decimal(obj.producto.precio or 0)
        cantidad = obj.cantidad or 1
        monto = Decimal("0.00")

        if tipo == "PORCENTAJE":
            porcentaje = Decimal(descuento.porcentaje or 0)
            monto = precio * (porcentaje / Decimal("100"))
        elif tipo == "PRECIO_FIJO":
            precio_fijo = Decimal(descuento.precio_fijo or 0)
            monto = precio - precio_fijo
        elif tipo == "CANTIDAD":
            grupos = cantidad // descuento.cantidad_requerida
            unidadesGratis = grupos * (descuento.cantidad_requerida - descuento.cantidad_pagada)
            monto = (Decimal(unidadesGratis) * precio) / Decimal(cantidad)

        return {
            "nombre": nombre,
            "tipo": tipo,
            "monto_por_unidad": round(monto, 2)
        }

    def create(self, validated_data):
        total = validated_data.pop("total", None)
        movimiento = Movimiento(**validated_data)
        if total is not None:
            movimiento.total = total
            movimiento.save(skip_descuentos=True)
        else:
            movimiento.save()
        return movimiento

# --- Descuentos ---

class CartItemSerializer(serializers.Serializer):
    producto_id = serializers.IntegerField(min_value=1)
    cantidad = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001")
    )


class CartPricingSerializer(serializers.Serializer):
    items = CartItemSerializer(many=True)

    def validate_items(self, items):
        ids = [item["producto_id"] for item in items]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("No repitas productos en el carrito.")
        return items


class ConsumableItemSerializer(serializers.Serializer):
    nombre = serializers.CharField(max_length=255)
    cantidad = serializers.IntegerField(min_value=1, max_value=999999999)
    precio_unitario = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0.01")
    )
    codigo_de_barras = serializers.CharField(max_length=32, allow_blank=True, default="")


class CheckoutSerializer(CartPricingSerializer):
    items = CartItemSerializer(many=True, default=list)
    consumibles = ConsumableItemSerializer(many=True, default=list)
    clave = serializers.UUIDField()
    turno_id = serializers.IntegerField(min_value=1, required=False)
    metodo_de_pago = serializers.ChoiceField(choices=Venta.METODO_PAGO_CHOICES)
    total_esperado = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0")
    )

    def validate(self, attrs):
        if not attrs["items"] and not attrs["consumibles"]:
            raise serializers.ValidationError("Agregá al menos un producto o consumible.")
        return attrs


class TurnoMontoSerializer(serializers.Serializer):
    efectivo = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal("0"))


class TurnoSerializer(serializers.ModelSerializer):
    sucursal = SucursalSerializer(read_only=True)
    abierto_por = serializers.StringRelatedField()
    cerrado_por = serializers.StringRelatedField()
    duracion_segundos = serializers.SerializerMethodField()
    total_ventas = serializers.DecimalField(max_digits=None, decimal_places=2, read_only=True)
    cantidad_ventas = serializers.IntegerField(read_only=True)
    total_por_medio = serializers.SerializerMethodField()
    efectivo_esperado = serializers.SerializerMethodField()
    diferencia = serializers.SerializerMethodField()

    class Meta:
        model = Turno
        fields = [
            "id", "sucursal", "abierto_por", "cerrado_por", "fecha_inicio", "fecha_fin",
            "duracion_segundos", "efectivo_inicial", "efectivo_contado", "efectivo_esperado",
            "diferencia", "total_ventas", "cantidad_ventas", "total_por_medio",
        ]

    def get_duracion_segundos(self, obj):
        if obj.fecha_fin is None:
            return None
        return int((obj.fecha_fin - obj.fecha_inicio).total_seconds())

    def get_total_por_medio(self, obj):
        return {
            method: format(getattr(obj, f"total_{method}"), ".2f")
            for method, _ in Venta.METODO_PAGO_CHOICES
        }

    def get_efectivo_esperado(self, obj):
        # Open shifts show a live estimate. Closed shifts keep the amount used at closing.
        expected = obj.efectivo_esperado
        if expected is None:
            expected = obj.efectivo_inicial + obj.total_efectivo
        return format(expected, ".2f")

    def get_diferencia(self, obj):
        if obj.efectivo_contado is None:
            return None
        return format(obj.efectivo_contado - obj.efectivo_esperado, ".2f")


class TurnoMovimientoSerializer(serializers.ModelSerializer):
    producto = serializers.CharField(source="producto.descripcion")

    class Meta:
        model = Movimiento
        fields = ["id", "producto", "cantidad", "total"]


class TurnoVentaSerializer(serializers.ModelSerializer):
    usuario = serializers.StringRelatedField()
    anulada_por = serializers.StringRelatedField()
    movimientos = TurnoMovimientoSerializer(many=True, read_only=True)

    class Meta:
        model = Venta
        fields = [
            "id", "fecha_hora", "usuario", "metodo_de_pago", "total", "movimientos",
            "anulada_en", "anulada_por", "motivo_anulacion",
        ]


class AnularVentaSerializer(serializers.Serializer):
    motivo = serializers.CharField(max_length=255)


class ProductoDescuentoReadSerializer(serializers.ModelSerializer):
    descripcion = serializers.CharField(source="producto.descripcion")

    class Meta:
        model = ProductoDescuento
        fields = ["id", "producto", "descripcion", "cantidad"]

class DescuentoSerializer(serializers.ModelSerializer):
    productos = serializers.ListField(child=serializers.DictField(), write_only=True)
    items = ProductoDescuentoReadSerializer(many=True, read_only=True)

    class Meta:
        model = Descuento
        fields = [
            "id", "nombre", "tipo", "porcentaje", "precio_fijo",
            "cantidad_requerida", "cantidad_pagada", "activo",
            "productos", "items"
        ]

    def validate(self, data):
        tipo = data.get("tipo", getattr(self.instance, "tipo", None))
        productos = data.get("productos", [])

        # Evitar validación completa en PATCH parcial
        if self.partial or (self.instance and not productos and "productos" not in self.initial_data):
            return data

        if not productos:
            raise serializers.ValidationError("Debes seleccionar al menos un producto.")

        if tipo == "PRECIO_FIJO":
            if not data.get("precio_fijo"):
                raise serializers.ValidationError("Debes ingresar un precio fijo.")
            if len(productos) < 2:
                raise serializers.ValidationError("El combo debe tener al menos 2 productos.")
            for p in productos:
                if "id" not in p or "cantidad" not in p:
                    raise serializers.ValidationError("Cada producto debe tener id y cantidad.")
        elif tipo == "PORCENTAJE":
            if not data.get("porcentaje"):
                raise serializers.ValidationError("Debes ingresar un porcentaje.")
            for p in productos:
                if "id" not in p:
                    raise serializers.ValidationError("Cada producto debe tener un id.")
        elif tipo == "CANTIDAD":
            if not data.get("cantidad_requerida") or not data.get("cantidad_pagada"):
                raise serializers.ValidationError("Debes ingresar cantidades requeridas y pagadas.")
            for p in productos:
                if "id" not in p:
                    raise serializers.ValidationError("Cada producto debe tener un id.")

        return data

    def create(self, validated_data):
        productos_data = validated_data.pop("productos", [])
        descuento = Descuento.objects.create(**validated_data)

        if validated_data["tipo"] == "PRECIO_FIJO":
            for p in productos_data:
                producto = Producto.objects.get(id=p["id"])
                cantidad = p.get("cantidad", 1)
                ProductoDescuento.objects.create(
                    producto=producto,
                    descuento=descuento,
                    cantidad=cantidad
                )
        else:
            for p in productos_data:
                producto = Producto.objects.get(id=p["id"])
                descuento.productos.add(producto)

        return descuento

    def update(self, instance, validated_data):
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance
