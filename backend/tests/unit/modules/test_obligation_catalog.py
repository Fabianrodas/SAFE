"""Publication state must gate rules used for company applicability."""

from datetime import date
from typing import Any

from app.modules.obligations.catalog import _rule_evaluation
from app.modules.obligations.rules import Applicability


def _rule(state: str) -> dict[str, Any]:
    return {
        "regla_obligacion_id": "rule-1",
        "prioridad": 1,
        "rule_active": True,
        "estado_publicacion": state,
        "tipo_contribuyente_id": None,
        "estructura_societaria_id": None,
        "actividad_economica_id": None,
        "cluster_id": None,
        "tamano_empresa": None,
        "requiere_contabilidad": None,
        "requiere_declaracion_impuestos": None,
        "requiere_agente_retencion": None,
        "noveno_digito_desde": None,
        "noveno_digito_hasta": None,
        "formula_fecha": None,
        "formula_fecha_validada": False,
        "formula_monto": None,
        "formula_monto_validada": False,
        "vigente_desde": date(2027, 1, 1),
        "vigente_hasta": None,
    }


def test_rule_pending_review_is_visible_but_never_applied() -> None:
    result = _rule_evaluation(
        [_rule("EN_REVISION")],
        {},
        date(2027, 1, 1),
        [],
    )

    assert result == {
        "state": Applicability.UNDETERMINED,
        "reason": "RULE_PENDING_REVIEW",
        "rule_id": None,
    }


def test_rule_draft_does_not_displace_existing_published_version() -> None:
    published = _rule("PUBLICADA")
    published["vigente_desde"] = date(2026, 1, 1)
    draft = _rule("BORRADOR")
    draft["regla_obligacion_id"] = "draft-1"

    result = _rule_evaluation(
        [draft, published],
        {},
        date(2026, 6, 1),
        [],
    )

    assert result["state"] is Applicability.APPLIES
    assert result["rule_id"] == "rule-1"


def test_matching_draft_keeps_nonmatching_published_rule_undetermined() -> None:
    published = _rule("PUBLICADA")
    published["requiere_contabilidad"] = True
    draft = _rule("BORRADOR")
    draft["requiere_contabilidad"] = False
    draft["regla_obligacion_id"] = "draft-1"

    result = _rule_evaluation(
        [published, draft],
        {"lleva_contabilidad": False},
        date(2027, 2, 1),
        [],
    )

    assert result["state"] is Applicability.UNDETERMINED
    assert result["reason"] == "RULE_PENDING_REVIEW"
    assert result["rule_id"] is None


def test_inactive_draft_does_not_count_as_pending_review() -> None:
    draft = _rule("BORRADOR")
    draft["rule_active"] = False

    result = _rule_evaluation([draft], {}, date(2027, 1, 1), [])

    assert result["state"] is Applicability.UNDETERMINED
    assert result["reason"] == "NO_PUBLISHED_RULE"


def test_matching_higher_priority_draft_blocks_a_lower_priority_published_rule() -> None:
    published = _rule("PUBLICADA")
    published["prioridad"] = 1
    draft = _rule("EN_REVISION")
    draft["prioridad"] = 2
    draft["regla_obligacion_id"] = "draft-2"

    result = _rule_evaluation(
        [published, draft],
        {},
        date(2027, 1, 1),
        [],
    )

    assert result["state"] is Applicability.UNDETERMINED
    assert result["reason"] == "RULE_PENDING_REVIEW"
    assert result["rule_id"] is None


def test_equal_priority_published_matches_are_explicitly_ambiguous() -> None:
    first = _rule("PUBLICADA")
    second = _rule("PUBLICADA")
    second["regla_obligacion_id"] = "rule-2"

    result = _rule_evaluation(
        [first, second],
        {},
        date(2027, 1, 1),
        [],
    )

    assert result["state"] is Applicability.UNDETERMINED
    assert result["reason"] == "AMBIGUOUS_ACTIVE_RULES"
