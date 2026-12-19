"""Ensure the Instinct admin account exists for the Control Room."""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Ensure the Instinct admin account exists and is staff."

    def handle(self, *args, **options):
        User = get_user_model()
        admin_user, created = User.objects.get_or_create(
            username="instinct_admin",
            defaults={
                "email": "instinct_admin@localhost",
                "is_staff": True,
                "is_superuser": True,
                "is_active": True,
            },
        )
        admin_user.email = admin_user.email or "instinct_admin@localhost"
        admin_user.is_staff = True
        admin_user.is_superuser = True
        admin_user.is_active = True
        admin_user.set_password("InstinctAdmin!2026")
        admin_user.save(
            update_fields=["email", "password", "is_staff", "is_superuser", "is_active"],
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Instinct admin ready: instinct_admin ({'created' if created else 'updated'})"
            )
        )
