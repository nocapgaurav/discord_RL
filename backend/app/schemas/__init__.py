"""Pydantic schemas — one module per domain, mirroring ``app.models``.

Import individual modules (e.g. ``from app.schemas.users import UserResponse``)
to avoid circular imports.  The :mod:`app.schemas.common` module hosts the
shared error envelope, pagination shape and ORM base.
"""

__all__: tuple[str, ...] = ()
