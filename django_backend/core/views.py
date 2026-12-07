import random
from django.db.models import Count, Sum
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from .models import Lead, PhoneAccessRequest, PropertyUnit, SalesSqcMetric, UserProfile
from .serializers import (
    LeadSerializer,
    PhoneAccessRequestSerializer,
    PropertyUnitSerializer,
    UserProfileSerializer,
    resolve_actor_from_context,
)


class PropertyUnitViewSet(viewsets.ModelViewSet):
    queryset = PropertyUnit.objects.select_related("assigned_sales").all()
    serializer_class = PropertyUnitSerializer

    def list(self, request, *args, **kwargs):
        role, _ = resolve_actor_from_context({"request": request})
        serializer = self.get_serializer(self.get_queryset(), many=True)
        return Response({"results": serializer.data, "count": len(serializer.data), "role": role})

    def create(self, request, *args, **kwargs):
        role, actor = resolve_actor_from_context({"request": request})
        data = request.data
        finishing = data.get("finishing", "متشطب")
        prefix = "FA" if finishing == "متشطب" else "HF"
        code = f"{prefix}{random.randint(100000, 999999)}"
        district = data.get("district", "كمبوند البروج")
        unit_type = data.get("unit_type", "شقة سكنية")
        assigned = actor if role == "SALES" else UserProfile.objects.filter(role="SALES").first()

        unit = PropertyUnit.objects.create(
            code=code,
            title=f"{unit_type} {finishing} في {district}",
            unit_type=unit_type,
            district=district,
            finishing=finishing,
            is_featured=bool(data.get("is_featured", False)),
            status="متاح",
            area_sqm=int(data.get("area_sqm", 150)),
            floor=data.get("floor", "الدور الثاني"),
            rooms=int(data.get("rooms", 3)),
            bathrooms=int(data.get("bathrooms", 2)),
            price_egp=int(data.get("price_egp", 4500000)),
            down_payment_egp=int(data.get("price_egp", 4500000)),
            installment_years=0,
            utilities=data.get(
                "utilities",
                {"water": True, "electricity": True, "gas": False, "elevator": True, "garage": True},
            ),
            public_notes=data.get("public_notes", ""),
            private_admin_notes=f"تمت الإضافة عبر البوابة بواسطة {actor.display_name if actor else 'النظام'}.",
            owner_name=data.get("owner_name", "مالك وحدة"),
            owner_phone=data.get("owner_phone", "01000000000"),
            assigned_sales=assigned,
            cover_image_url="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
            gallery_urls=[
                "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
                "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80",
            ],
        )
        return Response(self.get_serializer(unit).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        role, _ = resolve_actor_from_context({"request": request})
        if role == "SALES":
            return Response(
                {"error": "صلاحية تعديل حالة الوحدة متاحة للإدارة فقط."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return super().partial_update(request, *args, **kwargs)


class LeadViewSet(viewsets.ModelViewSet):
    queryset = Lead.objects.select_related("assigned_sales").all()
    serializer_class = LeadSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        role, profile = resolve_actor_from_context({"request": self.request})
        if role == "SALES" and profile:
            return qs.filter(assigned_sales=profile)
        return qs

    def list(self, request, *args, **kwargs):
        role, _ = resolve_actor_from_context({"request": request})
        serializer = self.get_serializer(self.get_queryset(), many=True)
        return Response({"results": serializer.data, "count": len(serializer.data), "role": role})

    def create(self, request, *args, **kwargs):
        role, actor = resolve_actor_from_context({"request": request})
        data = request.data
        assigned = actor if role == "SALES" else UserProfile.objects.filter(role="SALES").first()
        lead = Lead.objects.create(
            ref_code=f"TD-{random.randint(9200, 9999)}",
            client_name=data.get("client_name", ""),
            client_phone=data.get("client_phone", ""),
            interest_district=data.get("interest_district", "كمبوند البروج"),
            budget_egp=int(data.get("budget_egp", 5000000)),
            status="جديد",
            assigned_sales=assigned,
            notes=data.get("notes", ""),
        )
        return Response(self.get_serializer(lead).data, status=status.HTTP_201_CREATED)


class PhoneAccessRequestViewSet(viewsets.ModelViewSet):
    queryset = PhoneAccessRequest.objects.select_related("requested_by", "decided_by").all()
    serializer_class = PhoneAccessRequestSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        role, profile = resolve_actor_from_context({"request": self.request})
        if role == "SALES" and profile:
            return qs.filter(requested_by=profile)
        return qs

    def list(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_queryset(), many=True)
        pending_count = PhoneAccessRequest.objects.filter(status="PENDING").count()
        return Response({"results": serializer.data, "pending_count": pending_count})

    def create(self, request, *args, **kwargs):
        _, actor = resolve_actor_from_context({"request": request})
        if not actor:
            return Response({"error": "مستخدم غير معروف."}, status=status.HTTP_400_BAD_REQUEST)

        target_type = str(request.data.get("target_type", "")).upper()
        target_ref = str(request.data.get("target_ref", "")).strip()
        reason = str(request.data.get("reason", "")).strip()

        if target_type not in ("UNIT", "LEAD") or not target_ref or len(reason) < 4:
            return Response(
                {"error": "يرجى تحديد الهدف وكتابة سبب واضح لطلب الرقم."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_label = target_ref
        if target_type == "UNIT":
            unit = PropertyUnit.objects.filter(code=target_ref).first()
            if unit:
                target_label = f"{unit.district} — {unit.unit_type} {unit.area_sqm}م²"
        else:
            lead = Lead.objects.filter(ref_code=target_ref).first()
            if lead:
                target_label = f"العميل {lead.client_name} — {lead.interest_district}"

        existing = PhoneAccessRequest.objects.filter(
            requested_by=actor, target_type=target_type, target_ref=target_ref, status="PENDING"
        ).first()
        if existing:
            return Response(self.get_serializer(existing).data)

        req_obj = PhoneAccessRequest.objects.create(
            request_code=f"PR-2026-{PhoneAccessRequest.objects.count() + 101}",
            requested_by=actor,
            target_type=target_type,
            target_ref=target_ref,
            target_label=target_label,
            reason=reason,
            status="PENDING",
        )
        return Response(self.get_serializer(req_obj).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        role, actor = resolve_actor_from_context({"request": request})
        if role not in ("CEO", "ADMIN"):
            return Response(
                {"error": "الموافقة على طلبات الأرقام متاحة للمدير التنفيذي والأدمن فقط."},
                status=status.HTTP_403_FORBIDDEN,
            )
        req_obj = self.get_object()
        req_obj.status = "APPROVED"
        req_obj.decided_by = actor
        req_obj.decided_at = timezone.now()
        req_obj.save()
        return Response(self.get_serializer(req_obj).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        role, actor = resolve_actor_from_context({"request": request})
        if role not in ("CEO", "ADMIN"):
            return Response(
                {"error": "رفض طلبات الأرقام متاحة للمدير التنفيذي والأدمن فقط."},
                status=status.HTTP_403_FORBIDDEN,
            )
        req_obj = self.get_object()
        req_obj.status = "REJECTED"
        req_obj.decided_by = actor
        req_obj.decided_at = timezone.now()
        req_obj.save()
        return Response(self.get_serializer(req_obj).data)


@api_view(["GET"])
def team_list(request):
    users = UserProfile.objects.select_related("user").all()
    return Response({"users": UserProfileSerializer(users, many=True).data})


@api_view(["GET"])
def dashboard_summary(request):
    role, _ = resolve_actor_from_context({"request": request})
    if role not in ("CEO", "ADMIN"):
        return Response(
            {"error": "لوحة المتابعة التنفيذية متاحة للإدارة العليا فقط."},
            status=status.HTTP_403_FORBIDDEN,
        )

    available_qs = PropertyUnit.objects.filter(status="متاح")
    portfolio_value = available_qs.aggregate(total=Sum("price_egp"))["total"] or 0
    district_rows = (
        available_qs.values("district")
        .annotate(count=Count("id"), total_value_egp=Sum("price_egp"))
        .order_by("-total_value_egp")
    )

    sqc_rows = [
        {
            "sales_id": m.sales_profile.demo_key,
            "display_name": m.sales_profile.display_name,
            "sales_alias": m.sales_profile.sales_alias,
            "ads": m.ads,
            "data_entries": m.data_entries,
            "clients": m.clients,
            "visits": m.visits,
            "closed_deals": m.closed_deals,
            "sales_volume_egp": m.sales_volume_egp,
            "sqc_score": m.sqc_score,
        }
        for m in SalesSqcMetric.objects.select_related("sales_profile").order_by("-sqc_score")
    ]

    return Response(
        {
            "total_units": PropertyUnit.objects.count(),
            "available_units": available_qs.count(),
            "featured_units": available_qs.filter(is_featured=True).count(),
            "sold_units": PropertyUnit.objects.filter(status="مباع").count(),
            "portfolio_value_egp": portfolio_value,
            "monthly_visits": sum(r["visits"] for r in sqc_rows),
            "closed_deals_month": sum(r["closed_deals"] for r in sqc_rows),
            "pending_phone_requests": PhoneAccessRequest.objects.filter(status="PENDING").count(),
            "total_leads": Lead.objects.count(),
            "active_leads": Lead.objects.exclude(status="تم البيع").count(),
            "sqc_leaderboard": sqc_rows,
            "district_breakdown": list(district_rows),
        }
    )
