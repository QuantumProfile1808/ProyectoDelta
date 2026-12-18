# API access

API requests require a valid JWT (`Authorization: JWT <access>`) or DRF token.
Login and token refresh remain available without an access token.

- Staff (`User.is_staff`) manage users, profiles, permissions, promotions and backups.
- `POST /api/descuento/aplicar/` is available to authenticated employees for cart
  pricing using active products in their assigned branch. It does not change stock
  or promotions. Promotion management remains restricted to staff.
- Authenticated employees can read categories and their branch's active products,
  branch details and movements. They can create sales for active products in their
  assigned branch, but cannot edit/delete movements or adjust inventory.
- The server assigns the logged-in user to new movements.
- Staff manage registration, including `/api-auth/users/`. Self-service user
  updates cannot change `is_staff` or `is_superuser`.
- Backup downloads use authenticated requests. Employees do not see backup controls.

For an existing initialized database without a staff account, run
`python manage.py createsuperuser` from this directory. Role decisions use
`User.is_staff`, matching the frontend's protected admin routes.

Checkout, inventory, and backup regression tests (isolated SQLite database):

```sh
python -B manage.py test api --noinput
```

Apply the database changes with `python manage.py migrate` before using the updated app.
`0001_initial` creates the baseline API schema,
`0002_reconcile_migration_history` replaces the older steps through `0014`, and
`0015_decimal_stock_and_checkout` adds three decimal places to stock and groups
new sales in `Venta`. Historical movements remain available in the existing reports.
A database with a partially applied older history requires the migration files
from the version that created it.
