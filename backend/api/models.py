from django.db import models
from django.contrib.auth.models import User
from decimal import Decimal

class Sucursal(models.Model):
    direccion = models.CharField(max_length=255)
    localidad = models.CharField(max_length=100)

    def __str__(self):
        return f"{self.localidad} - {self.direccion}"

class Proveedor(models.Model):
    descripcion = models.CharField(max_length=255)
    contacto = models.CharField(max_length=255)

    def __str__(self):
        return self.descripcion

class Categoria(models.Model):
    descripcion = models.CharField(max_length=100)

    def __str__(self):
        return self.descripcion

class Permiso(models.Model):
    descripcion = models.CharField(max_length=100)

    def __str__(self):
        return self.descripcion

class Producto(models.Model):
    sucursal = models.ForeignKey(Sucursal, on_delete=models.SET_NULL, null=True, blank=True)
    categoria = models.ForeignKey(Categoria, on_delete=models.SET_NULL, null=True, blank=True)
    stock = models.DecimalField(max_digits=13, decimal_places=3, default=0)
    medida = models.BooleanField(default=False)
    descripcion = models.CharField(max_length=255)
    # Store the barcode as text to preserve leading zeros.
    codigo_de_barras = models.CharField(max_length=32, blank=True, default="")
    imagen_url = models.URLField(max_length=500, blank=True, default="")
    precio = models.DecimalField(max_digits=10, decimal_places=2)
    is_active = models.BooleanField(default=True)
    # One-off items are kept for sale history and excluded from the catalog.
    es_consumible = models.BooleanField(default=False)

    def __str__(self):
        return self.descripcion

class Perfil(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    sucursal = models.ForeignKey(Sucursal, on_delete=models.SET_NULL, null=True, blank=True)
    permiso = models.ForeignKey(Permiso, on_delete=models.SET_NULL, null=True, blank=True)
    dni = models.CharField(max_length=20, blank=True, null=True)

    def __str__(self):
        return f"Perfil de {self.user.username}"

class Turno(models.Model):
    sucursal = models.ForeignKey(Sucursal, on_delete=models.PROTECT)
    abierto_por = models.ForeignKey(
        User, related_name="turnos_abiertos", on_delete=models.SET_NULL, null=True, blank=True,
    )
    cerrado_por = models.ForeignKey(
        User, related_name="turnos_cerrados", on_delete=models.SET_NULL, null=True, blank=True,
    )
    fecha_inicio = models.DateTimeField(auto_now_add=True)
    fecha_fin = models.DateTimeField(null=True, blank=True)
    efectivo_inicial = models.DecimalField(max_digits=14, decimal_places=2)
    efectivo_contado = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    efectivo_esperado = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)

    class Meta:
        # The branch has one shared drawer, even if several cashiers are logged in.
        constraints = [
            models.UniqueConstraint(
                fields=["sucursal"], condition=models.Q(fecha_fin__isnull=True),
                name="api_turno_open_per_branch",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(fecha_fin__isnull=True, efectivo_contado__isnull=True, efectivo_esperado__isnull=True)
                    | models.Q(
                        fecha_fin__gte=models.F("fecha_inicio"), fecha_fin__isnull=False,
                        efectivo_contado__isnull=False, efectivo_esperado__isnull=False,
                    )
                ),
                name="api_turno_close_fields",
            ),
        ]

    def __str__(self):
        return f"Turno #{self.pk}"


class Venta(models.Model):
    METODO_PAGO_CHOICES = [
        ('efectivo', 'Efectivo'),
        ('debito', 'Débito'),
        ('credito', 'Crédito'),
        ('transferencia', 'Transferencia'),
        ('otro', 'Otro'),
    ]

    clave = models.UUIDField(unique=True)
    usuario = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    sucursal = models.ForeignKey(Sucursal, on_delete=models.SET_NULL, null=True, blank=True)
    # Historic sales and backups can predate shift tracking.
    turno = models.ForeignKey(
        Turno, related_name="ventas", on_delete=models.PROTECT, null=True, blank=True,
    )
    fecha_hora = models.DateTimeField(auto_now_add=True)
    metodo_de_pago = models.CharField(max_length=20, choices=METODO_PAGO_CHOICES)
    total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    solicitud = models.JSONField(default=dict)
    # Keep the original sale and record the reversal separately in stock history.
    anulada_en = models.DateTimeField(null=True, blank=True)
    anulada_por = models.ForeignKey(
        User, related_name="ventas_anuladas", on_delete=models.SET_NULL, null=True, blank=True,
    )
    motivo_anulacion = models.CharField(max_length=255, blank=True, default="")

    def __str__(self):
        return f"Venta #{self.id}"


class Movimiento(models.Model):
    TIPO_CHOICES = [
        ('entrada', 'Entrada'),
        ('salida', 'Salida'),
        ('anulacion', 'Anulación'),
    ]
    METODO_PAGO_CHOICES = Venta.METODO_PAGO_CHOICES

    producto = models.ForeignKey('Producto', on_delete=models.CASCADE)
    usuario = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    venta = models.ForeignKey(Venta, related_name="movimientos", on_delete=models.SET_NULL, null=True, blank=True)

    fecha = models.DateField(null=True, blank=True)
    hora = models.TimeField(null=True, blank=True)

    tipo_de_movimiento = models.CharField(max_length=10, choices=TIPO_CHOICES, null=True, blank=True)
    metodo_de_pago = models.CharField(max_length=20, choices=METODO_PAGO_CHOICES, null=True, blank=True)

    cantidad = models.FloatField()
    descripcion = models.TextField(blank=True)

    total = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    precio_venta = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    promocion_venta = models.JSONField(null=True, blank=True)


    def aplicar_descuentos(self):
        """Calcula el precio total aplicando los descuentos activos."""
        subtotal = Decimal(self.producto.precio) * Decimal(self.cantidad)

        for descuento in self.producto.descuentos.filter(activo=True):
            if descuento.tipo == "PORCENTAJE" and descuento.porcentaje:
                subtotal -= subtotal * (descuento.porcentaje / Decimal(100))

            elif descuento.tipo == "PRECIO_FIJO" and descuento.precio_fijo:
                # aplica precio fijo si la cantidad de productos >= cantidad_requerida
                if self.cantidad >= (descuento.cantidad_requerida or 1):
                    subtotal = descuento.precio_fijo

            elif descuento.tipo == "CANTIDAD":
                # Ejemplo: 2x1 → cantidad_requerida=2, cantidad_pagada=1
                if descuento.cantidad_requerida and descuento.cantidad_pagada:
                    grupos = int(self.cantidad // descuento.cantidad_requerida)
                    resto = int(self.cantidad % descuento.cantidad_requerida)
                    subtotal = (
                        grupos * descuento.cantidad_pagada * self.producto.precio
                        + resto * self.producto.precio
                    )

        return subtotal

    def save(self, *args, **kwargs):
        # Permite guardar un total ya calculado (p. ej. descuentos de combos)
        skip_descuentos = kwargs.pop("skip_descuentos", False)
        if not skip_descuentos and self.venta_id is None:
            # Antes de guardar, calcular el total con descuentos aplicados
            self.total = self.aplicar_descuentos()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Movimiento #{self.id} - {self.producto} - {self.tipo_de_movimiento}"

    

class Descuento(models.Model):
    TIPO_DESCUENTO = [
        ("PORCENTAJE", "Porcentaje sobre el total"),
        ("PRECIO_FIJO", "Precio fijo por combo"),
        ("CANTIDAD", "Ej: 2x1, 3x2"),
    ]

    nombre = models.CharField(max_length=100)
    tipo = models.CharField(max_length=20, choices=TIPO_DESCUENTO)

    productos = models.ManyToManyField(Producto, through="ProductoDescuento", related_name="descuentos")

    porcentaje = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    precio_fijo = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    cantidad_requerida = models.PositiveIntegerField(null=True, blank=True)
    cantidad_pagada = models.PositiveIntegerField(null=True, blank=True)

    activo = models.BooleanField(default=True)

    def __str__(self):
        return self.nombre
    
class ProductoDescuento(models.Model):
    producto = models.ForeignKey(Producto, on_delete=models.CASCADE)
    descuento = models.ForeignKey(Descuento, on_delete=models.CASCADE, related_name="items")
    cantidad = models.PositiveIntegerField(default=1)

    def __str__(self):
        return f"{self.producto} x{self.cantidad} en {self.descuento.nombre}"

