"""Ensure the Instinct admin account exists for the Control Room."""

import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Ensure the Instinct admin account exists and is staff."

    def handle(self, *args, **options):
        username = (os.getenv("DJANGO_ADMIN_USERNAME") or "instinct_admin").strip()
        password = (os.getenv("DJANGO_ADMIN_PASSWORD") or "").strip()
        if not password:
            raise CommandError(
                "Set DJANGO_ADMIN_PASSWORD in your environment before running ensure_admin "
                "(or use `python manage.py createsuperuser`)."
            )
        User = get_user_model()
        admin_user, created = User.objects.get_or_create(
            username=username,
            defaults={
                "email": os.getenv("DJANGO_ADMIN_EMAIL") or f"{username}@localhost",
                "is_staff": True,
                "is_superuser": True,
                "is_active": True,
            },
        )
        admin_user.email = admin_user.email or f"{username}@localhost"
        admin_user.is_staff = True
        admin_user.is_superuser = True
        admin_user.is_active = True
        admin_user.set_password(password)
        admin_user.save(
            update_fields=["email", "password", "is_staff", "is_superuser", "is_active"],
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Instinct admin ready: {username} ({'created' if created else 'updated'})"
            )
        )
