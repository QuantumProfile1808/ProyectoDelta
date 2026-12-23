import json
from collections import Counter, defaultdict

from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import User
from django.core import serializers
from django.core.serializers.base import DeserializationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from rest_framework.exceptions import ValidationError
from rest_framework.views import APIView
from rest_framework.permissions import IsAdminUser
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from .models import Producto, Categoria, Movimiento, Sucursal, Perfil, Permiso, Descuento, ProductoDescuento, Turno, Venta

BACKUP_MODELS = (Movimiento, Venta, Turno, ProductoDescuento, Descuento, Perfil, Producto, Permiso, Sucursal, Categoria)
BACKUP_MODEL_LABELS = {model._meta.label_lower for model in BACKUP_MODELS}
ACCOUNT_LABEL = User._meta.label_lower
ACCOUNT_FIELDS = {"username", "first_name", "last_name"}
ACCOUNT_REFERENCES = {
    Perfil: ("user_id",),
    Movimiento: ("usuario_id",),
    Venta: ("usuario_id", "anulada_por_id"),
    Turno: ("abierto_por_id", "cerrado_por_id"),
}


def validate_accounts(records):
    accounts = {}
    usernames = set()
    for record in records:
        source_id = record.get("pk")
        fields = record.get("fields")
        if (
            type(source_id) is not int or source_id < 1 or source_id in accounts
            or not isinstance(fields, dict) or fields.keys() != ACCOUNT_FIELDS
            or any(not isinstance(value, str) or len(value) > 150 for value in fields.values())
            or not fields["username"].strip() or fields["username"] in usernames
        ):
            raise ValidationError("La copia tiene datos de cuentas inválidos o duplicados.")

        accounts[source_id] = fields
        usernames.add(fields["username"])
    return accounts


def restore_account_ids(accounts):
    # User IDs from the backup can differ from the ones in this installation.
    account_ids = {}
    for source_id, fields in accounts.items():
        account, _ = User.objects.get_or_create(
            username=fields["username"],
            defaults={
                "first_name": fields["first_name"],
                "last_name": fields["last_name"],
                "password": make_password(None),
                "is_active": False,
            },
        )
        account_ids[source_id] = account.pk
    return account_ids


def validate_backup_links(entries, accounts):
    ids_by_model = defaultdict(set)
    related_accounts = set()
    for entry in entries:
        obj = entry.object
        ids = ids_by_model[type(obj)]
        if obj.pk is None or obj.pk in ids:
            raise ValidationError("La copia tiene registros sin identificador o duplicados.")
        ids.add(obj.pk)

        for reference in ACCOUNT_REFERENCES.get(type(obj), ()):
            account_id = getattr(obj, reference)
            if account_id is not None:
                related_accounts.add(account_id)

    account_ids = accounts.keys() if accounts else User.objects.in_bulk(related_accounts).keys()
    if related_accounts - account_ids:
        raise ValidationError("Falta una cuenta vinculada a un perfil, movimiento, venta o turno.")

    for entry in entries:
        for field in entry.object._meta.concrete_fields:
            if not field.is_relation or field.related_model not in BACKUP_MODELS:
                continue
            related_id = getattr(entry.object, field.attname)
            if related_id is not None and related_id not in ids_by_model[field.related_model]:
                raise ValidationError("La copia contiene registros vinculados que faltan.")


class BackupExportView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        data = serializers.serialize("python", User.objects.all(), fields=ACCOUNT_FIELDS)
        for model in reversed(BACKUP_MODELS):
            data.extend(serializers.serialize("python", model.objects.all()))
        response = JsonResponse(data, safe=False)
        response['Content-Disposition'] = 'attachment; filename="backup.json"'
        return response


class BackupImportView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = (MultiPartParser, FormParser)
    preview_only = False

    def post(self, request):
        if "archivo" not in request.FILES:
            return Response({"status": "error", "mensaje": "No se recibió archivo"}, status=400)

        try:
            records = json.loads(request.FILES["archivo"].read())
        except ValueError as error:
            raise ValidationError("El archivo no contiene un respaldo JSON válido.") from error

        allowed_labels = BACKUP_MODEL_LABELS | {ACCOUNT_LABEL}
        if not isinstance(records, list) or any(
            not isinstance(record, dict)
            or not isinstance(record.get("model"), str)
            or record["model"] not in allowed_labels
            or not isinstance(record.get("fields"), dict)
            for record in records
        ):
            raise ValidationError("El archivo contiene registros no admitidos en un respaldo.")

        accounts = validate_accounts(record for record in records if record["model"] == ACCOUNT_LABEL)
        business_records = [record for record in records if record["model"] != ACCOUNT_LABEL]
        try:
            objects = list(serializers.deserialize("python", business_records))
            validate_backup_links(objects, accounts)
            if self.preview_only:
                # The preview returns before account creation or data replacement.
                counts = Counter(record["model"] for record in business_records)
                return Response({
                    "productos": counts["api.producto"],
                    "promociones": counts["api.descuento"],
                    "movimientos": counts["api.movimiento"],
                    "ventas": counts["api.venta"],
                    "turnos": counts["api.turno"],
                    "cuentas": len(accounts),
                })

            with transaction.atomic():
                account_ids = restore_account_ids(accounts)
                # Remove dependent records before the records they reference.
                for model in BACKUP_MODELS:
                    model.objects.all().delete()
                for entry in objects:
                    # The opening cashier and the closing cashier may be different accounts.
                    if account_ids:
                        for reference in ACCOUNT_REFERENCES.get(type(entry.object), ()):
                            source_id = getattr(entry.object, reference)
                            if source_id is not None:
                                setattr(entry.object, reference, account_ids[source_id])
                    entry.save()
        except (DeserializationError, IntegrityError) as error:
            raise ValidationError("La copia contiene datos o vínculos que no se pueden restaurar.") from error

        return Response({"status": "ok", "mensaje": "Datos restaurados desde backup"})
