import re
from rest_framework import serializers
from .models import Lead, PhoneAccessRequest, PropertyUnit, UserProfile

PHONE_PATTERN_LATIN = re.compile(r"(?:\+?2)?0?1[0125][\s.-]?\d{3,4}[\s.-]?\d{4}")
PHONE_PATTERN_ARABIC = re.compile(r"(?:\+?٢)?٠?١[٠١٢٥][\s.-]?[٠-٩]{3,4}[\s.-]?[٠-٩]{4}")


def sanitize_phone_numbers(text: str) -> str:
    if not text:
        return ""
    cleaned = PHONE_PATTERN_LATIN.sub("[رقم مخفي - اطلبه من الأدمن]", text)
    return PHONE_PATTERN_ARABIC.sub("[رقم مخفي - اطلبه من الأدمن]", cleaned)


def resolve_actor_from_context(context) -> tuple[str, UserProfile | None]:
    request = context.get("request")
    if not request:
        return "SALES", None

    role = (request.headers.get("X-Demo-Role") or "SALES").upper()
    if role not in ("CEO", "ADMIN", "SALES"):
        role = "SALES"

    demo_key = (request.headers.get("X-Demo-User") or "").strip()
    profile = None
    if demo_key:
        profile = UserProfile.objects.filter(demo_key=demo_key, role=role).first()
    if not profile:
        profile = UserProfile.objects.filter(role=role).first()
    return role, profile


class UserProfileSerializer(serializers.ModelSerializer):
    id = serializers.CharField(source="demo_key", read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = UserProfile
        fields = ["id", "username", "display_name", "role", "sales_alias", "title_ar"]


class PropertyUnitSerializer(serializers.ModelSerializer):
    assigned_sales_id = serializers.SerializerMethodField()
    assigned_sales_name = serializers.SerializerMethodField()
    phone_unlocked = serializers.SerializerMethodField()
    phone_request_status = serializers.SerializerMethodField()

    class Meta:
        model = PropertyUnit
        fields = [
            "id",
            "code",
            "title",
            "unit_type",
            "district",
            "finishing",
            "is_featured",
            "status",
            "area_sqm",
            "floor",
            "rooms",
            "bathrooms",
            "price_egp",
            "down_payment_egp",
            "installment_years",
            "utilities",
            "public_notes",
            "private_admin_notes",
            "owner_name",
            "owner_phone",
            "phone_unlocked",
            "phone_request_status",
            "assigned_sales_id",
            "assigned_sales_name",
            "cover_image_url",
            "gallery_urls",
            "created_at",
        ]

    def _get_latest_request_status(self, obj: PropertyUnit):
        role, profile = resolve_actor_from_context(self.context)
        if role in ("CEO", "ADMIN") or not profile:
            return None
        req = (
            PhoneAccessRequest.objects.filter(
                requested_by=profile, target_type="UNIT", target_ref=obj.code
            )
            .order_by("-created_at")
            .first()
        )
        return req.status if req else None

    def get_assigned_sales_id(self, obj: PropertyUnit):
        return obj.assigned_sales.demo_key if obj.assigned_sales else ""

    def get_assigned_sales_name(self, obj: PropertyUnit):
        return obj.assigned_sales.display_name if obj.assigned_sales else ""

    def get_phone_request_status(self, obj: PropertyUnit):
        return self._get_latest_request_status(obj)

    def get_phone_unlocked(self, obj: PropertyUnit):
        role, _ = resolve_actor_from_context(self.context)
        if role in ("CEO", "ADMIN"):
            return True
        return self._get_latest_request_status(obj) == "APPROVED"

    def to_representation(self, instance: PropertyUnit):
        data = super().to_representation(instance)
        role, _ = resolve_actor_from_context(self.context)

        if role == "SALES":
            unlocked = data["phone_unlocked"]
            data["public_notes"] = sanitize_phone_numbers(data.get("public_notes", ""))
            data["private_admin_notes"] = None
            if not unlocked:
                data["owner_name"] = None
                data["owner_phone"] = None

        return data


class LeadSerializer(serializers.ModelSerializer):
    assigned_sales_id = serializers.SerializerMethodField()
    assigned_sales_name = serializers.SerializerMethodField()
    phone_unlocked = serializers.SerializerMethodField()
    phone_request_status = serializers.SerializerMethodField()

    class Meta:
        model = Lead
        fields = [
            "id",
            "ref_code",
            "client_name",
            "client_phone",
            "phone_unlocked",
            "phone_request_status",
            "interest_district",
            "budget_egp",
            "status",
            "assigned_sales_id",
            "assigned_sales_name",
            "notes",
            "created_at",
        ]

    def _get_latest_request_status(self, obj: Lead):
        role, profile = resolve_actor_from_context(self.context)
        if role in ("CEO", "ADMIN") or not profile:
            return None
        req = (
            PhoneAccessRequest.objects.filter(
                requested_by=profile, target_type="LEAD", target_ref=obj.ref_code
            )
            .order_by("-created_at")
            .first()
        )
        return req.status if req else None

    def get_assigned_sales_id(self, obj: Lead):
        return obj.assigned_sales.demo_key if obj.assigned_sales else ""

    def get_assigned_sales_name(self, obj: Lead):
        return obj.assigned_sales.display_name if obj.assigned_sales else ""

    def get_phone_request_status(self, obj: Lead):
        return self._get_latest_request_status(obj)

    def get_phone_unlocked(self, obj: Lead):
        role, _ = resolve_actor_from_context(self.context)
        if role in ("CEO", "ADMIN"):
            return True
        return self._get_latest_request_status(obj) == "APPROVED"

    def to_representation(self, instance: Lead):
        data = super().to_representation(instance)
        role, _ = resolve_actor_from_context(self.context)
        if role == "SALES":
            data["notes"] = sanitize_phone_numbers(data.get("notes", ""))
            if not data["phone_unlocked"]:
                data["client_phone"] = None
        return data


class PhoneAccessRequestSerializer(serializers.ModelSerializer):
    requested_by_id = serializers.CharField(source="requested_by.demo_key", read_only=True)
    requested_by_name = serializers.CharField(source="requested_by.display_name", read_only=True)
    decided_by_name = serializers.SerializerMethodField()

    class Meta:
        model = PhoneAccessRequest
        fields = [
            "id",
            "request_code",
            "requested_by_id",
            "requested_by_name",
            "target_type",
            "target_ref",
            "target_label",
            "reason",
            "status",
            "decided_by_name",
            "created_at",
            "decided_at",
        ]

    def get_decided_by_name(self, obj: PhoneAccessRequest):
        return obj.decided_by.display_name if obj.decided_by else None
