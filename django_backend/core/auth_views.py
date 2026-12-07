from django.contrib.auth.models import User
from django.core import signing
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import UserProfile

TOKEN_SALT = "topdeal-hub-bearer-auth-v1"
TOKEN_MAX_AGE_SECONDS = 60 * 60 * 12

ROLE_DEFAULT_PAGES = {
    "CEO": [
        "dashboard",
        "featured",
        "finished",
        "half_finished",
        "leads",
        "phone_requests",
        "master_db",
        "permissions",
    ],
    "ADMIN": [
        "dashboard",
        "featured",
        "finished",
        "half_finished",
        "leads",
        "phone_requests",
        "master_db",
        "permissions",
    ],
    "SALES": ["featured", "finished", "half_finished", "leads", "phone_requests", "master_db"],
}

VALID_PAGES = set(ROLE_DEFAULT_PAGES["CEO"])


def serialize_profile(profile: UserProfile) -> dict:
    pages = profile.allowed_pages or ROLE_DEFAULT_PAGES.get(profile.role, ROLE_DEFAULT_PAGES["SALES"])
    return {
        "id": profile.demo_key,
        "username": profile.user.username,
        "email": profile.user.email,
        "display_name": profile.display_name,
        "role": profile.role,
        "sales_alias": profile.sales_alias,
        "title_ar": profile.title_ar,
        "allowed_pages": pages,
        "is_active": profile.is_active and profile.user.is_active,
    }


def make_bearer_token(profile: UserProfile) -> str:
    return signing.dumps(
        {"sub": profile.demo_key, "role": profile.role},
        salt=TOKEN_SALT,
    )


def get_authenticated_profile(request) -> UserProfile | None:
    header = request.headers.get("Authorization") or ""
    if not header.startswith("Bearer "):
        return None
    token = header[7:].strip()
    try:
        payload = signing.loads(token, salt=TOKEN_SALT, max_age=TOKEN_MAX_AGE_SECONDS)
    except signing.BadSignature:
        return None
    return (
        UserProfile.objects.select_related("user")
        .filter(demo_key=payload.get("sub"), is_active=True, user__is_active=True)
        .first()
    )


@api_view(["POST"])
def email_login(request):
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    if not email or not password:
        return Response(
            {"error": "يرجى إدخال البريد الإلكتروني وكلمة المرور."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if not user or not user.check_password(password):
        return Response(
            {"error": "البريد الإلكتروني أو كلمة المرور غير صحيحة."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    profile = getattr(user, "profile", None)
    if not profile or not profile.is_active:
        return Response(
            {"error": "الحساب موقوف حالياً."},
            status=status.HTTP_403_FORBIDDEN,
        )

    return Response({"token": make_bearer_token(profile), "user": serialize_profile(profile)})


@api_view(["GET", "POST"])
def manage_users(request):
    actor = get_authenticated_profile(request)
    if not actor or actor.role not in ("CEO", "ADMIN") or "permissions" not in (actor.allowed_pages or []):
        return Response(
            {"error": "إدارة المستخدمين والصلاحيات متاحة للإدارة فقط."},
            status=status.HTTP_403_FORBIDDEN,
        )

    if request.method == "GET":
        profiles = UserProfile.objects.select_related("user").all()
        return Response({"users": [serialize_profile(p) for p in profiles]})

    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    display_name = str(request.data.get("display_name", "")).strip()
    role = str(request.data.get("role", "SALES")).upper()
    title_ar = str(request.data.get("title_ar", "استشاري مبيعات")).strip()
    raw_pages = request.data.get("allowed_pages")

    if not email or len(password) < 6 or not display_name or role not in ("CEO", "ADMIN", "SALES"):
        return Response(
            {"error": "يرجى إدخال بيانات المستخدم وكلمة المرور (6 أحرف فأكثر) بشكل صحيح."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if role == "CEO" and actor.role != "CEO":
        return Response(
            {"error": "إنشاء حساب مدير تنفيذي متاح للمدير التنفيذي فقط."},
            status=status.HTTP_403_FORBIDDEN,
        )
    if User.objects.filter(email__iexact=email).exists():
        return Response(
            {"error": "البريد الإلكتروني مسجل مسبقاً."},
            status=status.HTTP_409_CONFLICT,
        )

    pages = [p for p in (raw_pages or ROLE_DEFAULT_PAGES[role]) if p in VALID_PAGES]
    if not pages:
        pages = ROLE_DEFAULT_PAGES[role]

    username = email.split("@")[0] + f"_{User.objects.count() + 1}"
    user = User.objects.create_user(username=username, email=email, password=password)
    profile = UserProfile.objects.create(
        user=user,
        demo_key=f"user_{user.id}",
        display_name=display_name,
        role=role,
        sales_alias=display_name,
        title_ar=title_ar,
        allowed_pages=pages,
        is_active=True,
    )
    return Response(serialize_profile(profile), status=status.HTTP_201_CREATED)


@api_view(["PATCH"])
def update_user_permissions(request, demo_key: str):
    actor = get_authenticated_profile(request)
    if not actor or actor.role not in ("CEO", "ADMIN") or "permissions" not in (actor.allowed_pages or []):
        return Response(
            {"error": "تعديل صلاحيات الصفحات متاح للإدارة فقط."},
            status=status.HTTP_403_FORBIDDEN,
        )

    target = UserProfile.objects.select_related("user").filter(demo_key=demo_key).first()
    if not target:
        return Response({"error": "المستخدم غير موجود."}, status=status.HTTP_404_NOT_FOUND)
    if target.role == "CEO" and actor.role != "CEO":
        return Response({"error": "لا يمكن تعديل حساب المدير التنفيذي."}, status=status.HTTP_403_FORBIDDEN)

    if "role" in request.data and request.data["role"] in ("CEO", "ADMIN", "SALES"):
        if request.data["role"] == "CEO" and actor.role != "CEO":
            return Response({"error": "غير مصرح بالترقية إلى CEO."}, status=status.HTTP_403_FORBIDDEN)
        target.role = request.data["role"]

    if "allowed_pages" in request.data and isinstance(request.data["allowed_pages"], list):
        cleaned = [p for p in request.data["allowed_pages"] if p in VALID_PAGES]
        if cleaned:
            target.allowed_pages = cleaned

    if "is_active" in request.data and isinstance(request.data["is_active"], bool):
        target.is_active = request.data["is_active"]

    new_password = str(request.data.get("password") or "").strip()
    if new_password:
        if len(new_password) < 6:
            return Response({"error": "كلمة المرور يجب أن تكون 6 أحرف فأكثر."}, status=status.HTTP_400_BAD_REQUEST)
        target.user.set_password(new_password)
        target.user.save()

    target.save()
    return Response(serialize_profile(target))
