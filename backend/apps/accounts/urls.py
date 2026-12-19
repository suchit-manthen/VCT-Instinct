from django.urls import path

from apps.accounts.views import (
    LoginView,
    LogoutView,
    MeView,
    PublicProfileView,
    RegisterView,
)

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/logout/", LogoutView.as_view(), name="logout"),
    path("auth/me/", MeView.as_view(), name="me"),
    path("profiles/<str:username>/", PublicProfileView.as_view(), name="profile"),
]
