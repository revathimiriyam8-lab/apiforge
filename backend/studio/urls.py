from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health_view, name="health"),
    path("bootstrap", views.bootstrap_view, name="bootstrap"),
    path("execute", views.execute_view, name="execute"),
    path("execute/cancel", views.cancel_execute_view, name="execute_cancel"),
    path("collections", views.collections_view, name="collections"),
    path("collections/<str:col_id>", views.collection_detail_view, name="collection_detail"),
    path("environments", views.environments_view, name="environments"),
    path("environments/<str:env_id>", views.environment_detail_view, name="environment_detail"),
    path("history", views.history_view, name="history"),
    path("docs/<str:col_id>", views.doc_detail_view, name="doc_detail"),
    path("mocks", views.mocks_view, name="mocks"),
    path("mock-logs", views.mock_logs_view, name="mock_logs"),
    path("settings", views.settings_view, name="settings"),
    path("backups", views.backups_view, name="backups"),
    path("backups/<str:backup_id>/restore", views.backup_restore_view, name="backup_restore"),
    path("validate/json", views.validate_json_view, name="validate_json"),
    path("import/openapi", views.import_openapi_view, name="import_openapi"),
    path("import/curl", views.import_curl_view, name="import_curl"),
    path("auth/status", views.auth_status_view, name="auth_status"),
    path("auth/register", views.auth_register_view, name="auth_register"),
    path("auth/login", views.auth_login_view, name="auth_login"),
    path("auth/logout", views.auth_logout_view, name="auth_logout"),
]
