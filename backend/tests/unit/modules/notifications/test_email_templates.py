from app.modules.notifications.email_templates import render_collaborator_notification


def test_collaborator_notification_templates_use_fixed_subjects_and_safe_body() -> None:
    request = render_collaborator_notification(
        "NEW_REQUEST", title="Nueva solicitud de servicio", message="Revisa tu bandeja."
    )
    review = render_collaborator_notification(
        "NEW_REVIEW", title="Recibiste una reseña", message="Una empresa dejó una reseña."
    )

    assert request.subject == "Tienes una nueva solicitud en SAFE"
    assert request.body == "Nueva solicitud de servicio\n\nRevisa tu bandeja."
    assert review.subject == "Recibiste una reseña en SAFE"
    assert review.body == "Recibiste una reseña\n\nUna empresa dejó una reseña."


def test_collaborator_notification_templates_reject_unknown_types() -> None:
    try:
        render_collaborator_notification("PASSWORD_RESET", title="x", message="y")
    except ValueError as error:
        assert str(error) == "unsupported collaborator notification email type"
    else:
        raise AssertionError("unknown notification types must not be sent")
