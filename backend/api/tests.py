import json
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Categoria, Descuento, Movimiento, Perfil, Producto, ProductoDescuento, Sucursal, Turno, Venta


class CheckoutAndBackupTests(APITestCase):
    def setUp(self):
        self.branch = Sucursal.objects.create(direccion="1", localidad="Prueba")
        self.category = Categoria.objects.create(descripcion="Almacén")
        self.cashier = User.objects.create_user("caja")
        self.admin = User.objects.create_user("admin", is_staff=True)
        Perfil.objects.create(user=self.cashier, sucursal=self.branch)
        self.shift = Turno.objects.create(sucursal=self.branch, abierto_por=self.cashier, efectivo_inicial="50.35")
        self.client.force_authenticate(user=self.cashier)
        self.weight = self.product("Queso", "400.00", "2.000", measured=True)
        self.unit = self.product("Alfajor", "80.00", "3")

    def product(self, name, price, stock, *, measured=False):
        return Producto.objects.create(
            descripcion=name, precio=price, stock=stock, medida=measured,
            sucursal=self.branch, categoria=self.category,
        )

    def checkout_body(self):
        return {
            "clave": str(uuid4()),
            "metodo_de_pago": "efectivo",
            "total_esperado": "180.00",
            "items": [
                {"producto_id": self.weight.pk, "cantidad": "0.250"},
                {"producto_id": self.unit.pk, "cantidad": "1"},
            ],
        }

    def confirm(self, data):
        return self.client.post(reverse("checkout"), data, format="json")

    def upload(self, endpoint, content):
        return self.client.post(
            reverse(endpoint),
            {"archivo": SimpleUploadedFile("respaldo.json", content)},
            format="multipart",
        )

    def test_sale_with_weight_and_units_can_be_retried(self):
        data = self.checkout_body()
        created = self.confirm(data)
        self.assertEqual(created.status_code, 201, created.data)
        retry = self.confirm({**data, "items": list(reversed(data["items"]))})
        self.assertEqual(retry.status_code, 200, retry.data)
        self.assertEqual(retry.data, created.data)
        self.assertEqual(self.confirm({**data, "metodo_de_pago": "transferencia"}).status_code, 409)

        sale = Venta.objects.get()
        self.assertEqual(sale.turno_id, self.shift.pk)
        self.assertEqual(sale.movimientos.count(), 2)
        self.assertEqual(sale.total, Decimal("180.00"))
        self.weight.refresh_from_db()
        self.unit.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("1.750"))
        self.assertEqual(self.unit.stock, Decimal("2.000"))

    def test_cash_close_excludes_other_payment_methods_and_retries_keep_original_shift(self):
        cash = {**self.checkout_body(), "turno_id": self.shift.pk}
        self.assertEqual(self.confirm(cash).status_code, 201)

        coworker = User.objects.create_user("segunda-caja")
        Perfil.objects.create(user=coworker, sucursal=self.branch)
        self.client.force_authenticate(user=coworker)
        # Four one-line sales and one two-line sale still count as five payments.
        for method in ["transferencia", "debito", "credito", "otro"]:
            self.assertEqual(self.confirm({
                "turno_id": self.shift.pk, "clave": str(uuid4()), "metodo_de_pago": method,
                "total_esperado": "10.20",
                "consumibles": [{"nombre": "Maní suelto", "precio_unitario": "5.10", "cantidad": 2}],
            }).status_code, 201)
        close_url = reverse("turno-cerrar", args=[self.shift.pk])
        closed = self.client.post(close_url, {"efectivo": "229.80"}, format="json")
        self.assertEqual(closed.status_code, 200, closed.data)
        self.assertEqual(closed.data["total_por_medio"], {
            "efectivo": "180.00", "transferencia": "10.20", "debito": "10.20", "credito": "10.20", "otro": "10.20",
        })
        self.assertEqual(closed.data["efectivo_esperado"], "230.35")
        self.assertEqual(closed.data["diferencia"], "-0.55")
        self.assertEqual(closed.data["abierto_por"], "caja")
        self.assertEqual(closed.data["cerrado_por"], "segunda-caja")
        self.assertEqual(self.client.post(close_url, {"efectivo": "0"}, format="json").status_code, 409)

        self.client.force_authenticate(user=self.cashier)
        self.assertEqual(self.confirm(cash).status_code, 200)
        self.assertEqual(self.confirm(self.checkout_body()).status_code, 400)
        opened = self.client.post(reverse("turno-abrir"), {"efectivo": "0"}, format="json")
        self.assertEqual(opened.status_code, 201, opened.data)
        self.assertEqual(self.confirm({**cash, "clave": str(uuid4())}).status_code, 400)

        self.client.force_authenticate(user=self.admin)
        detail = self.client.get(reverse("turno-detail", args=[self.shift.pk]))
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertEqual(detail.data["cantidad_ventas"], 5)
        self.assertEqual(detail.data["total_ventas"], "220.80")
        self.assertCountEqual([item["producto"] for item in detail.data["ventas"][0]["movimientos"]], ["Queso", "Alfajor"])
        self.assertEqual(detail.data["ventas"][-1]["usuario"], "segunda-caja")
        self.assertIsNotNone(detail.data["duracion_segundos"])

    def test_branch_access_and_one_open_shift_per_drawer(self):
        self.assertEqual(self.client.get(reverse("turno-list")).status_code, 403)
        current = self.client.get(reverse("turno-actual"))
        self.assertEqual(current.data["turno"]["id"], self.shift.pk)
        duplicate = self.client.post(reverse("turno-abrir"), {"efectivo": "0"}, format="json")
        self.assertEqual(duplicate.status_code, 409)

        remote_branch = Sucursal.objects.create(direccion="2", localidad="Prueba")
        remote_cashier = User.objects.create_user("otra-sucursal")
        Perfil.objects.create(user=remote_cashier, sucursal=remote_branch)
        self.client.force_authenticate(user=remote_cashier)
        self.assertEqual(self.client.get(reverse("turno-actual"), {"sucursal": self.branch.pk}).status_code, 403)
        close = self.client.post(reverse("turno-cerrar", args=[self.shift.pk]), {"efectivo": "0"}, format="json")
        self.assertEqual(close.status_code, 409)
        self.assertEqual(self.client.post(reverse("turno-abrir"), {"efectivo": "0"}, format="json").status_code, 201)
        self.assertEqual(Turno.objects.filter(fecha_fin__isnull=True).count(), 2)
        remote_shift = Turno.objects.get(sucursal=remote_branch)
        closed = self.client.post(reverse("turno-cerrar", args=[remote_shift.pk]), {"efectivo": "0"}, format="json")
        self.assertEqual(closed.status_code, 200)

        self.client.force_authenticate(user=self.admin)
        listing = self.client.get(reverse("turno-list"), {"sucursal": self.branch.pk})
        self.assertEqual([row["id"] for row in listing.data["results"]], [self.shift.pk])
        for state, shift in (("abierto", self.shift), ("cerrado", remote_shift)):
            listing = self.client.get(reverse("turno-list"), {"estado": state})
            self.assertEqual(listing.data["count"], 1)
            self.assertEqual(listing.data["results"][0]["id"], shift.pk)

    def test_cancellation_restores_stock_once_and_reconciles_cash(self):
        data = self.checkout_body()
        data["consumibles"] = [{"nombre": "Sueltos", "cantidad": 2, "precio_unitario": "1.25"}]
        data["total_esperado"] = "182.50"
        sale_id = self.confirm(data).data["id"]
        url = reverse("venta-anular", args=[sale_id])
        self.assertEqual(self.client.post(url, {"motivo": "  "}, format="json").status_code, 400)

        colleague = User.objects.create_user("colega")
        Perfil.objects.create(user=colleague, sucursal=self.branch)
        self.client.force_authenticate(user=colleague)
        self.assertEqual(self.client.get(reverse("venta-mi-turno")).data["count"], 0)
        self.assertEqual(self.client.post(url, {"motivo": "Error"}, format="json").status_code, 404)

        self.client.force_authenticate(user=self.cashier)
        listed = self.client.get(reverse("venta-mi-turno"))
        self.assertEqual(listed.data["results"][0]["id"], sale_id)
        cancelled = self.client.post(url, {"motivo": "Cliente devolvió el pedido"}, format="json")
        self.assertEqual(cancelled.status_code, 200, cancelled.data)
        self.assertEqual(cancelled.data["anulada_por"], "caja")
        retry = self.client.post(url, {"motivo": "Reintento"}, format="json")
        self.assertEqual(retry.data, cancelled.data)
        self.assertTrue(self.confirm(data).data["anulada"])
        self.weight.refresh_from_db()
        self.unit.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("2.000"))
        self.assertEqual(self.unit.stock, Decimal("3.000"))
        self.assertEqual(Producto.objects.get(es_consumible=True).stock, Decimal("0"))
        reversals = Movimiento.objects.filter(venta_id=sale_id, tipo_de_movimiento="anulacion")
        self.assertEqual(reversals.count(), 3)
        self.assertEqual(sum(reversals.values_list("total", flat=True)), Decimal("-182.50"))

        close_url = reverse("turno-cerrar", args=[self.shift.pk])
        closed = self.client.post(close_url, {"efectivo": "50.35"}, format="json")
        self.assertEqual(closed.data["efectivo_esperado"], "50.35")
        self.assertEqual(closed.data["diferencia"], "0.00")
        self.assertEqual(closed.data["total_por_medio"]["efectivo"], "0.00")
        self.assertEqual(closed.data["cantidad_ventas"], 0)

        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.client.get(reverse("movimiento-resumen")).data, [])
        self.assertEqual(self.client.get(reverse("bff-dashboard")).data["movimientos_por_tipo"]["anulacion"], 3)
        shift = self.client.get(reverse("turno-detail", args=[self.shift.pk]))
        self.assertEqual(len(shift.data["ventas"][0]["movimientos"]), 3)
        backup = self.client.get(reverse("backup-export")).content
        restored = self.upload("backup-import", backup)
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertEqual(Venta.objects.get(pk=sale_id).anulada_por, self.cashier)
        self.assertEqual(reversals.count(), 3)

    def test_admin_can_cancel_transfer_but_not_after_closing(self):
        transfer = {**self.checkout_body(), "metodo_de_pago": "transferencia"}
        transfer_id = self.confirm(transfer).data["id"]
        cash_id = self.confirm(self.checkout_body()).data["id"]
        self.client.force_authenticate(user=self.admin)
        cancelled = self.client.post(reverse("venta-anular", args=[transfer_id]), {"motivo": "Duplicada"}, format="json")
        self.assertEqual(cancelled.status_code, 200, cancelled.data)

        self.client.force_authenticate(user=self.cashier)
        closed = self.client.post(reverse("turno-cerrar", args=[self.shift.pk]), {"efectivo": "230.35"}, format="json")
        self.assertEqual(closed.data["efectivo_esperado"], "230.35")
        self.assertEqual(closed.data["total_por_medio"]["transferencia"], "0.00")
        self.assertEqual(closed.data["cantidad_ventas"], 1)
        self.client.force_authenticate(user=self.admin)
        rejected = self.client.post(reverse("venta-anular", args=[cash_id]), {"motivo": "Tarde"}, format="json")
        self.assertEqual(rejected.status_code, 400)
        self.assertIsNone(Venta.objects.get(pk=cash_id).anulada_en)

    def test_failure_writing_movements_rolls_back_sale_and_stock(self):
        # Force the movement insert to fail after the stock update.
        with patch.object(Movimiento.objects, "bulk_create", side_effect=IntegrityError):
            with self.assertRaises(IntegrityError):
                self.confirm(self.checkout_body())

        self.weight.refresh_from_db()
        self.unit.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("2.000"))
        self.assertEqual(self.unit.stock, Decimal("3.000"))
        self.assertFalse(Venta.objects.exists())
        self.assertFalse(Movimiento.objects.exists())

    def test_checkout_prices_the_entire_combo_and_checks_stock(self):
        promotion = Descuento.objects.create(nombre="Combo", tipo="PRECIO_FIJO", precio_fijo="430.00")
        ProductoDescuento.objects.create(descuento=promotion, producto=self.weight)
        ProductoDescuento.objects.create(descuento=promotion, producto=self.unit)
        data = self.checkout_body()
        data["items"][0]["cantidad"] = "1"
        data["total_esperado"] = "480.00"
        self.assertEqual(self.confirm(data).status_code, 400)
        self.assertFalse(Venta.objects.exists())

        data["total_esperado"] = "430.00"
        self.assertEqual(self.confirm(data).status_code, 201)
        self.assertEqual(Venta.objects.get().total, Decimal("430.00"))
        self.assertEqual(
            {movement.promocion_venta["nombre"] for movement in Movimiento.objects.all()}, {"Combo"}
        )
        data["clave"] = str(uuid4())
        data["items"][0]["cantidad"] = "1.001"
        self.assertEqual(self.confirm(data).status_code, 400)
        self.assertEqual(Venta.objects.count(), 1)

    def test_inventory_receives_decimal_stock_and_validates_units(self):
        self.client.force_authenticate(user=self.admin)
        url = reverse("movimiento-list")
        received = self.client.post(url, {
            "producto": self.weight.pk, "cantidad": "0.125", "tipo_de_movimiento": "entrada"
        }, format="json")
        self.assertEqual(received.status_code, 201, received.data)
        self.weight.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("2.125"))
        rejected = self.client.post(url, {
            "producto": self.unit.pk, "cantidad": "0.125", "tipo_de_movimiento": "entrada"
        }, format="json")
        self.assertEqual(rejected.status_code, 400)
        product_url = reverse("producto-detail", args=[self.unit.pk])
        self.assertEqual(self.client.patch(product_url, {"stock": "2.125"}, format="json").status_code, 400)

    def test_preview_preserves_current_inventory_and_restore_recovers_sale(self):
        self.assertEqual(self.confirm(self.checkout_body()).status_code, 201)
        self.client.force_authenticate(user=self.admin)
        content = self.client.get(reverse("backup-export")).content
        self.weight.stock = Decimal("9.000")
        self.weight.save(update_fields=["stock"])

        preview = self.upload("backup-preview", content)
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data, {
            "productos": 2, "promociones": 0, "movimientos": 2, "ventas": 1, "turnos": 1, "cuentas": 2
        })
        self.weight.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("9.000"))

        broken_records = [
            row for row in json.loads(content) if row["model"] != "api.venta"
        ]
        broken = self.upload("backup-preview", json.dumps(broken_records).encode())
        self.assertEqual(broken.status_code, 400)
        self.assertEqual(Venta.objects.count(), 1)
        result = self.upload("backup-import", content)
        self.assertEqual(result.status_code, 200, result.data)
        self.weight.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("1.750"))
        self.assertEqual(Venta.objects.get().movimientos.count(), 2)
        self.assertEqual(Venta.objects.get().turno.abierto_por, self.cashier)

    def test_backup_with_integer_stock_and_without_sales_can_still_be_restored(self):
        self.client.force_authenticate(user=self.admin)
        records = json.loads(self.client.get(reverse("backup-export")).content)
        legacy_records = [row for row in records if row["model"] not in {"auth.user", "api.turno"}]
        for row in legacy_records:
            if row["model"] == "api.producto":
                row["fields"]["stock"] = int(Decimal(row["fields"]["stock"]))

        content = json.dumps(legacy_records).encode()
        preview = self.upload("backup-preview", content)
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data["ventas"], 0)
        restored = self.upload("backup-import", content)
        self.assertEqual(restored.status_code, 200, restored.data)
        self.weight.refresh_from_db()
        self.assertEqual(self.weight.stock, Decimal("2.000"))
        self.assertFalse(Turno.objects.exists())
