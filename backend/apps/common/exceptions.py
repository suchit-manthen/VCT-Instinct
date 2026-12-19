from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    """Normalize API errors so the frontend can render a single message."""
    response = exception_handler(exc, context)
    if response is None:
        return response

    detail = response.data
    if isinstance(detail, dict) and "detail" not in detail:
        messages = []
        for field, errors in detail.items():
            if isinstance(errors, (list, tuple)):
                messages.extend(str(error) for error in errors)
            else:
                messages.append(str(errors))
        response.data = {
            "detail": messages[0] if messages else "That request could not be completed.",
            "errors": detail,
        }
    elif isinstance(detail, list):
        response.data = {
            "detail": str(detail[0]) if detail else "That request could not be completed.",
            "errors": detail,
        }
    return response
