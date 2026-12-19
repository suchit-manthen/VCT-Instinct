from django.urls import path

from apps.analytics.views import AdminAnalyticsView

urlpatterns = [path("admin/analytics/", AdminAnalyticsView.as_view(), name="admin-analytics")]
