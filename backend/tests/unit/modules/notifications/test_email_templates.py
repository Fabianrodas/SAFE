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


def test_cancellation_and_reschedule_changes_have_their_own_email_subject() -> None:
    rendered = render_collaborator_notification(
        "CANCELLATION_RESCHEDULE",
        title="Nueva propuesta de horario",
        message="Una empresa propone cambiar el horario.",
    )

    assert rendered.subject == "Hay un cambio en una de tus solicitudes de SAFE"
    assert rendered.body == "Nueva propuesta de horario\n\nUna empresa propone cambiar el horario."
