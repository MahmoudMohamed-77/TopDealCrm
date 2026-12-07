from django.contrib.auth.models import User
from django.db import models


class UserProfile(models.Model):
    ROLE_CHOICES = [
        ("CEO", "CEO"),
        ("ADMIN", "Admin"),
        ("SALES", "Sales"),
    ]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    demo_key = models.SlugField(unique=True, max_length=60)
    display_name = models.CharField(max_length=120)
    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default="SALES")
    sales_alias = models.CharField(max_length=60, blank=True)
    title_ar = models.CharField(max_length=120, default="استشاري مبيعات")
    allowed_pages = models.JSONField(default=list)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.display_name} ({self.role})"


class PropertyUnit(models.Model):
    FINISHING_CHOICES = [
        ("متشطب", "متشطب"),
        ("نصف تشطيب", "نصف تشطيب"),
    ]
    STATUS_CHOICES = [
        ("متاح", "متاح"),
        ("إيقاف بيع", "إيقاف بيع"),
        ("مباع", "مباع"),
    ]

    code = models.CharField(max_length=24, unique=True, db_index=True)
    title = models.CharField(max_length=200)
    unit_type = models.CharField(max_length=60, default="شقة سكنية")
    district = models.CharField(max_length=100, db_index=True)
    finishing = models.CharField(max_length=20, choices=FINISHING_CHOICES)
    is_featured = models.BooleanField(default=False, db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="متاح")
    area_sqm = models.PositiveIntegerField()
    floor = models.CharField(max_length=60)
    rooms = models.PositiveSmallIntegerField(default=3)
    bathrooms = models.PositiveSmallIntegerField(default=2)
    price_egp = models.BigIntegerField()
    down_payment_egp = models.BigIntegerField(default=0)
    installment_years = models.PositiveSmallIntegerField(default=0)
    utilities = models.JSONField(default=dict)
    public_notes = models.TextField(blank=True)
    private_admin_notes = models.TextField(blank=True)
    owner_name = models.CharField(max_length=120)
    owner_phone = models.CharField(max_length=32)
    assigned_sales = models.ForeignKey(
        UserProfile,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_units",
    )
    cover_image_url = models.URLField(max_length=500)
    gallery_urls = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_featured", "-created_at"]

    def __str__(self):
        return f"{self.code} — {self.district}"


class Lead(models.Model):
    STATUS_CHOICES = [
        ("جديد", "جديد"),
        ("متابعة", "متابعة"),
        ("معاينة", "معاينة"),
        ("تم البيع", "تم البيع"),
    ]

    ref_code = models.CharField(max_length=24, unique=True, db_index=True)
    client_name = models.CharField(max_length=120)
    client_phone = models.CharField(max_length=32)
    interest_district = models.CharField(max_length=100)
    budget_egp = models.BigIntegerField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="جديد")
    assigned_sales = models.ForeignKey(
        UserProfile,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_leads",
    )
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.ref_code} — {self.client_name}"


class PhoneAccessRequest(models.Model):
    TARGET_TYPES = [
        ("UNIT", "Unit"),
        ("LEAD", "Lead"),
    ]
    STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("APPROVED", "Approved"),
        ("REJECTED", "Rejected"),
    ]

    request_code = models.CharField(max_length=32, unique=True)
    requested_by = models.ForeignKey(
        UserProfile,
        on_delete=models.CASCADE,
        related_name="phone_requests",
    )
    target_type = models.CharField(max_length=10, choices=TARGET_TYPES)
    target_ref = models.CharField(max_length=32, db_index=True)
    target_label = models.CharField(max_length=200, blank=True)
    reason = models.TextField()
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="PENDING")
    decided_by = models.ForeignKey(
        UserProfile,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="decided_phone_requests",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.request_code} ({self.status})"


class SalesSqcMetric(models.Model):
    sales_profile = models.OneToOneField(
        UserProfile, on_delete=models.CASCADE, related_name="sqc_metric"
    )
    ads = models.PositiveIntegerField(default=0)
    data_entries = models.PositiveIntegerField(default=0)
    clients = models.PositiveIntegerField(default=0)
    visits = models.PositiveIntegerField(default=0)
    closed_deals = models.PositiveIntegerField(default=0)
    sales_volume_egp = models.BigIntegerField(default=0)
    sqc_score = models.PositiveSmallIntegerField(default=0)

    def __str__(self):
        return f"SQC {self.sales_profile.display_name}: {self.sqc_score}"


class SalesRangeAllocation(models.Model):
    CONNECTION_CHOICES = [
        ("Connected", "Connected"),
        ("Not Connected", "Not Connected"),
    ]

    sales_name = models.CharField(max_length=120)
    report_label = models.CharField(max_length=120, blank=True)
    range_start = models.PositiveIntegerField()
    range_end = models.PositiveIntegerField()
    used_slots = models.PositiveIntegerField(default=0)
    connection_status = models.CharField(
        max_length=20, choices=CONNECTION_CHOICES, default="Connected"
    )
    responder_form_url = models.URLField(max_length=600)
    linked_profile = models.ForeignKey(
        UserProfile, on_delete=models.SET_NULL, null=True, blank=True, related_name="ranges"
    )

    class Meta:
        ordering = ["range_start"]

    def __str__(self):
        return f"{self.sales_name} ({self.range_start}-{self.range_end})"

