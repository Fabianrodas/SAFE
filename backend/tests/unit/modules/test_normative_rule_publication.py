"""Contiguous publication boundary checks for versioned obligation rules."""

from datetime import date, timedelta
from typing import Any

import pytest

from app.core.errors import ConflictError
from app.modules.admin.normative import _publication_predecessor


def _published(start: date, end: date | None = None) -> dict[str, Any]:
    return {
        "regla_obligacion_id": "published-1",
        "obligacion_id": "obligation-1",
        "estado_publicacion": "PUBLICADA",
        "activo": True,
        "prioridad": 10,
        "vigente_desde": start,
        "vigente_hasta": end,
        "tipo_contribuyente_id": "taxpayer-1",
        "estructura_societaria_id": None,
        "actividad_economica_id": None,
        "cluster_id": None,
        "tamano_empresa": None,
        "requiere_contabilidad": None,
        "requiere_declaracion_impuestos": None,
        "requiere_agente_retencion": None,
        "noveno_digito_desde": 0,
        "noveno_digito_hasta": 9,
    }


def _draft(start: date) -> dict[str, Any]:
    rule = _published(start)
    rule.update(
        regla_obligacion_id="draft-1",
        estado_publicacion="EN_REVISION",
        revision_aprobada=True,
        published_by=None,
    )
    return rule


def test_publication_closes_open_predecessor_on_the_day_before_new_version() -> None:
    start = date(2027, 1, 1)
    previous = _published(date(2026, 1, 1))

    predecessor = _publication_predecessor([previous], _draft(start))

    assert predecessor is not None
    assert predecessor["regla_obligacion_id"] == "published-1"
    assert start - timedelta(days=1) == date(2026, 12, 31)


def test_publication_accepts_an_already_contiguous_predecessor() -> None:
    start = date(2027, 1, 1)
    previous = _published(date(2026, 1, 1), end=start - timedelta(days=1))

    assert _publication_predecessor([previous], _draft(start)) == previous


def test_publication_rejects_a_gap_without_mutating_the_predecessor() -> None:
    start = date(2027, 1, 1)
    previous = _published(date(2026, 1, 1), end=start - timedelta(days=2))

    with pytest.raises(ConflictError) as error:
        _publication_predecessor([previous], _draft(start))

    assert error.value.code == "ADMIN_NORMATIVE_RULE_GAP"
    assert previous["vigente_hasta"] == start - timedelta(days=2)


def test_publication_rejects_overlapping_applicability_even_if_one_field_is_narrower() -> None:
    start = date(2027, 1, 1)
    previous = _published(date(2026, 1, 1))
    draft = _draft(start)
    draft["requiere_agente_retencion"] = True

    with pytest.raises(ConflictError) as error:
        _publication_predecessor([previous], draft)

    assert error.value.code == "ADMIN_NORMATIVE_RULE_OVERLAP"


def test_independent_priority_is_not_closed_as_a_version_predecessor() -> None:
    previous = _published(date(2026, 1, 1))
    draft = _draft(date(2027, 1, 1))
    draft["prioridad"] = 20

    assert _publication_predecessor([previous], draft) is None
