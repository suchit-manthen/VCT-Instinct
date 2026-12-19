def absolute_file_url(serializer, file_field):
    if not file_field:
        return None
    try:
        url = file_field.url
    except (ValueError, AttributeError):
        return None
    request = serializer.context.get("request")
    if request is not None:
        return request.build_absolute_uri(url)
    return url


def public_username(user):
    if not user:
        return None
    return user.username
