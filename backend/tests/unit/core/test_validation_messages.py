"""Los errores de validación llegan al usuario en español, sin el texto técnico de Pydantic."""

from fastapi.exceptions import RequestValidationError

from app.core.errors import field_errors_from_validation


def test_translates_pydantic_messages_by_type() -> None:
    exc = RequestValidationError(
        [
            {"type": "missing", "loc": ("body", "correo"), "msg": "Field required"},
            {
                "type": "less_than_equal",
                "loc": ("body", "puntos"),
                "msg": "Input should be less than or equal to 100",
                "ctx": {"le": 100},
            },
            {
                "type": "value_error",
                "loc": ("body", "ruc"),
                "msg": "Value error, El RUC no es válido.",
            },
            {"type": "something_new", "loc": ("query", "x"), "msg": "Whatever"},
        ]
    )
    assert field_errors_from_validation(exc) == {
        "correo": ["Este campo es obligatorio."],
        "puntos": ["Debe ser menor o igual a 100."],
        "ruc": ["El RUC no es válido."],
        "x": ["El valor no es válido."],
    }
