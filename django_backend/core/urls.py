from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .auth_views import email_login, manage_users, update_user_permissions
from .views import (
    LeadViewSet,
    PhoneAccessRequestViewSet,
    PropertyUnitViewSet,
    dashboard_summary,
    team_list,
)

router = DefaultRouter()
router.register(r"units", PropertyUnitViewSet, basename="unit")
router.register(r"leads", LeadViewSet, basename="lead")
router.register(r"phone-requests", PhoneAccessRequestViewSet, basename="phone-request")

urlpatterns = [
    path("", include(router.urls)),
    path("auth/login/", email_login, name="email-login"),
    path("users/", manage_users, name="manage-users"),
    path("users/<slug:demo_key>/", update_user_permissions, name="update-user-permissions"),
    path("team/", team_list, name="team-list"),
    path("dashboard/", dashboard_summary, name="dashboard-summary"),
]
