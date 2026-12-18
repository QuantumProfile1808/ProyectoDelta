from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0001_initial"),
    ]

    replaces = [
        ("api", "0002_alter_movimiento_usuario_delete_usuario"),
        ("api", "0003_perfil"),
        ("api", "0004_remove_producto_proveedor_producto_medicion"),
        ("api", "0005_remove_producto_tipo_medida"),
        ("api", "0006_rename_medicion_producto_medida"),
        ("api", "0007_remove_movimiento_fecha_hora_and_more"),
        ("api", "0008_producto_is_active"),
        ("api", "0009_alter_producto_stock"),
        ("api", "0009_remove_movimiento_fecha_remove_movimiento_hora_and_more"),
        ("api", "0010_remove_movimiento_venta_movimiento_fecha_and_more"),
        ("api", "0011_merge_20250825_1715"),
        ("api", "0012_movimiento_total_descuento"),
        ("api", "0013_remove_descuento_productos_productodescuento"),
        ("api", "0014_descuento_productos"),
    ]

    # The current initial migration already creates the final API schema.
    operations = []
