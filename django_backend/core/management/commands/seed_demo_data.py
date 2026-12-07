import os
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.utils import timezone
from core.models import (
    Lead,
    PhoneAccessRequest,
    PropertyUnit,
    ROLE_DEFAULT_PAGES,
    SalesSqcMetric,
    UserProfile,
)


IMG_LIVING = "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=80"
IMG_FACADE = "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80"
IMG_VILLA = "https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=1200&q=80"
IMG_KITCHEN = "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80"
IMG_MASTER = "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=1200&q=80"
IMG_HALF = "https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=1200&q=80"


class Command(BaseCommand):
    help = "Seeds realistic El Shorouk City demo data for Top Deal Hub CEO presentation."

    def handle(self, *args, **options):
        PhoneAccessRequest.objects.all().delete()
        Lead.objects.all().delete()
        PropertyUnit.objects.all().delete()
        SalesSqcMetric.objects.all().delete()

        users_spec = [
            ("eng_emad", "emad.hawary", "topdealrealestate1@gmail.com", "م. عماد الهواري", "CEO", "CEO", "المدير التنفيذي"),
            ("mahmoud_admin", "mahmoud.admin", "admin@topdeal.investments", "Mahmoud - Admin", "ADMIN", "Admin Ops", "مدير العمليات والبيانات"),
            ("mahmoud_sales", "mahmoud.sales", "mahmoud@topdeal.investments", "Mahmoud (مبيعات)", "SALES", "Mahmoud", "استشاري مبيعات أول"),
            ("mohamed_ayman", "mohamed.ayman", "ayman@topdeal.investments", "محمد أيمن", "SALES", "محمد أيمن", "استشاري مبيعات"),
            ("seif_eldin", "seif.eldin", "saif@topdeal.investments", "م. سيف الدين", "SALES", "سيف الدين", "قائد فريق مبيعات"),
        ]

        initial_password = os.environ.get("ADMIN_INITIAL_PASSWORD", "").strip()
        profiles = {}
        for demo_key, username, email, display_name, role, alias, title_ar in users_spec:
            user, _ = User.objects.get_or_create(username=username, defaults={"email": email})
            user.email = email
            if initial_password:
                user.set_password(initial_password)
            else:
                user.set_unusable_password()
            user.save()
            profile, _ = UserProfile.objects.update_or_create(
                demo_key=demo_key,
                defaults={
                    "user": user,
                    "display_name": display_name,
                    "role": role,
                    "sales_alias": alias,
                    "title_ar": title_ar,
                    "allowed_pages": list(ROLE_DEFAULT_PAGES.get(role, [])),
                    "is_active": True,
                },
            )
            profiles[demo_key] = profile

        units_data = [
            ("FA100109", "شقة ألترا سوبر لوكس بفيو لاندسكيب مفتوح", "شقة سكنية", "كمبوند البروج", "متشطب", True, "متاح", 165, "الدور الثاني", 3, 2, 6850000, 4200000, 4, "أ. طارق المنشاوي", "01004589211", "mahmoud_sales", IMG_LIVING, "استلام فوري بالمرحلة الأولى فيو بحيرة صناعية وحدائق. للتنسيق السريع 01004589211 يرجى الرجوع للإدارة."),
            ("SE405019", "شقة كورنر بحري تطل على البوليفارد والحديقة المركزية", "شقة سكنية", "سوديك إيست", "متشطب", True, "متاح", 185, "الدور الثالث", 3, 3, 8400000, 5100000, 5, "م. حازم الشربيني", "01018874320", "seif_eldin", IMG_FACADE, "موقع مميز قريب من النادي الرياضي ومدخل طريق السويس بأرضيات بورسلين إسباني."),
            ("DF102008", "تاون هاوس كورنر بحديقة خاصة وحمام سباحة", "تاون هاوس", "كمبوند دفينا", "متشطب", True, "متاح", 285, "أرضي + أول + روف", 4, 4, 14900000, 14900000, 0, "د. شريف عبدالمقصود", "01223490811", "seif_eldin", IMG_VILLA, "مساحة أرض 340م وحديقة مزروعة بالكامل مع حمام سباحة خاص وتكييف مركزي."),
            ("MV209114", "شقة أرضي بحديقة خاصة 70م بتشطيب فندقي", "شقة بحديقة", "المعادي فيو", "متشطب", True, "متاح", 158, "أرضي بحديقة", 3, 2, 5950000, 3800000, 3, "أ. نيفين الجندي", "01119044521", "mohamed_ayman", IMG_KITCHEN, "مدخل خاص للحديقة وتطل على الممشى الرئيسي أمام مدينتي مباشرة."),
            ("SA204112", "شقة فاخرة بالحي السابع فيلات بحري صريح", "شقة سكنية", "الحي السابع", "متشطب", True, "متاح", 210, "الدور الأول علوي", 3, 3, 5400000, 5400000, 0, "أ. خالد السعدني", "01092234150", "mahmoud_sales", IMG_MASTER, "عمارة كلاسيكية واجهة حجر هاشمي خطوات من محور جمال عبدالناصر."),
            ("KF301005", "دوبلكس واسع بتراس مفتوح أمام نادي هليوبوليس", "دوبلكس", "حي النادي", "متشطب", True, "متاح", 260, "ثاني + ثالث", 4, 3, 7200000, 5000000, 2, "م. أشرف توفيق", "01005678312", "mohamed_ayman", IMG_LIVING, "فيو مفتوح غير مجروح على المساحات الخضراء لنادي هليوبوليس الشروق."),
            ("SH108201", "شقة متشطبة سوبر لوكس بالحي الأول شرق", "شقة سكنية", "الحي الأول", "متشطب", False, "متاح", 145, "الدور الثاني", 3, 2, 3650000, 3650000, 0, "أ. علاء الدين مصطفى", "01147829033", "mahmoud_sales", IMG_KITCHEN, "قريبة من بوابة الشروق 1 ومدرسة بريتش كولومبيا."),
            ("SH209415", "شقة ناصية بحري غربي بالحي الثاني غرب", "شقة سكنية", "الحي الثاني غرب", "متشطب", False, "متاح", 175, "الدور الثالث", 3, 2, 4150000, 4150000, 0, "أ. سلوى حسنين", "01061239874", "mohamed_ayman", IMG_MASTER, "تطل على حديقة وميدان هادئ وجاهزة للسكن الفوري."),
            ("SH401122", "فيلا مستقلة تشطيب حديث بالحي الرابع فيلات", "فيلا مستقلة", "الحي الرابع", "متشطب", True, "متاح", 420, "بدروم + أرضي + أول + روف", 5, 5, 19500000, 19500000, 0, "اللواء إيهاب كامل", "01001129450", "seif_eldin", IMG_VILLA, "فيلا خاصة بمساحة أرض 600م ومصعد داخلي وحديقة مزروعة."),
            ("SH803310", "شقة مودرن متشطبة بالحي الثامن بجوار بانوراما مول", "شقة سكنية", "الحي الثامن", "متشطب", False, "إيقاف بيع", 155, "الدور الأول", 3, 2, 3900000, 3900000, 0, "أ. تامر عبدالفتاح", "01276543219", "mahmoud_sales", IMG_LIVING, "موقع خدمي ممتاز بالقرب من مول بانوراما ومحور الشباب."),
            ("SH901407", "شقة فاخرة بالحي التاسع فيلات بتشطيب مهندس ديكور", "شقة سكنية", "الحي التاسع", "متشطب", False, "مباع", 195, "الدور الثاني", 3, 3, 4850000, 4850000, 0, "أ. يحيى الدسوقي", "01029987654", "seif_eldin", IMG_FACADE, "تم البيع من خلال فريق توب ديل الشروق."),
            ("Z400512", "شقة عائلية واسعة بالمنطقة الرابعة عمارات", "شقة سكنية", "المنطقة الرابعة", "متشطب", False, "متاح", 140, "الدور الثالث", 3, 2, 3250000, 3250000, 0, "أ. محمود فتحي", "01554321987", "mohamed_ayman", IMG_KITCHEN, "قريبة من المسجد الجامع والخدمات اليومية وعدادات كاملة."),
            ("HF100215", "شقة نصف تشطيب بالمرحلة الثانية كمبوند البروج", "شقة سكنية", "كمبوند البروج", "نصف تشطيب", True, "متاح", 170, "الدور الثاني", 3, 2, 5600000, 3400000, 5, "م. وليد الزيات", "01099887766", "mahmoud_sales", IMG_HALF, "محارة وحلوق وأساسيات كهرباء وسباكة فيو الحديقة المركزية. 01099887766"),
            ("HF204318", "بنتهاوس نصف تشطيب بروف خاص في سوديك إيست", "بنتهاوس", "سوديك إيست", "نصف تشطيب", True, "متاح", 225, "الرابع + روف", 3, 3, 7850000, 4900000, 4, "أ. رانيا المهدي", "01007654128", "seif_eldin", IMG_HALF, "استلام فوري مع روف خاص 65م ومظلة خشبية معتمدة."),
            ("HF701890", "شقة نصف تشطيب مساحة عائلية بالحي السابع", "شقة سكنية", "الحي السابع", "نصف تشطيب", False, "متاح", 205, "الدور الأول علوي", 3, 3, 4100000, 2800000, 2, "شركة النخيل للمقاولات", "01122334455", "mahmoud_sales", IMG_HALF, "عمارة حديثة واجهة مودرن وباب مصفح وألوميتال راكب."),
            ("HF802104", "دوبلكس أرضي بحديقة نصف تشطيب بالحي الثامن", "دوبلكس", "الحي الثامن", "نصف تشطيب", False, "متاح", 270, "أرضي + بيزمنت", 4, 3, 4750000, 4750000, 0, "م. هاني عبدالعزيز", "01208876543", "mohamed_ayman", IMG_HALF, "حديقة خاصة 90م بمدخل مستقل على شارع رئيسي."),
            ("HF409611", "شقة نصف تشطيب ناصية بالحي الرابع قريبة من النادي", "شقة سكنية", "الحي الرابع", "نصف تشطيب", False, "متاح", 180, "الدور الثاني", 3, 2, 3550000, 3550000, 0, "أ. كريم النجار", "01014455667", "mahmoud_sales", IMG_HALF, "خلف نادي الشروق الرياضي مباشرة بتقسيم ممتاز."),
            ("HF305920", "شقة نصف تشطيب في المعادي فيو استلام فوري", "شقة سكنية", "المعادي فيو", "نصف تشطيب", False, "متاح", 152, "الدور الأول", 3, 2, 4850000, 3100000, 3, "د. مروة الشافعي", "01066778899", "mohamed_ayman", IMG_HALF, "بجوار بوابة الكمبوند والمنطقة التجارية وتسهيلات ممتازة."),
        ]

        for row in units_data:
            PropertyUnit.objects.create(
                code=row[0],
                title=row[1],
                unit_type=row[2],
                district=row[3],
                finishing=row[4],
                is_featured=row[5],
                status=row[6],
                area_sqm=row[7],
                floor=row[8],
                rooms=row[9],
                bathrooms=row[10],
                price_egp=row[11],
                down_payment_egp=row[12],
                installment_years=row[13],
                utilities={"water": True, "electricity": True, "gas": row[4] == "متشطب", "elevator": True, "garage": True},
                owner_name=row[14],
                owner_phone=row[15],
                assigned_sales=profiles[row[16]],
                cover_image_url=row[17],
                gallery_urls=[row[17], IMG_FACADE, IMG_KITCHEN],
                public_notes=row[18],
                private_admin_notes="ملاحظة إدارية سرية: العمولة 1.5% والتنسيق المباشر من خلال الإدارة فقط.",
            )

        leads_data = [
            ("TD-9041", "محمد أحمد عبدالرحمن", "01003459821", "كمبوند البروج", 7500000, "جديد", "mahmoud_sales", "يبحث عن شقة 3 غرف متشطبة استلام فوري."),
            ("TD-8820", "كريم طارق الجبالي", "01009988776", "سوديك إيست", 12000000, "معاينة", "mahmoud_sales", "معاينة مؤكدة يوم الخميس الساعة 3 عصراً."),
            ("TD-7531", "أحمد السيد علي", "01112348765", "الحي السابع", 5200000, "متابعة", "mahmoud_sales", "طلب مقارنة بين وحدات الحي السابع."),
            ("TD-9104", "د. حسام الدين الشناوي", "01025678901", "كمبوند دفينا", 15500000, "معاينة", "seif_eldin", "عميل كاش مهتم بتاون هاوس DF102008."),
            ("TD-9112", "م. سارة العشري", "01228765432", "المعادي فيو", 6100000, "متابعة", "mohamed_ayman", "تفضل دور أرضي بحديقة."),
            ("TD-8955", "أ. وائل عبدالحميد", "01094561234", "حي النادي", 7400000, "معاينة", "mohamed_ayman", "يرغب في دوبلكس قريب من نادي هليوبوليس."),
            ("TD-8740", "م. عمر الشاذلي", "01006543218", "الحي الرابع", 20000000, "تم البيع", "seif_eldin", "تم إغلاق التعاقد ويبحث عن فيلا استثمارية."),
            ("TD-9188", "أ. شيرين المنصوري", "01156789012", "كمبوند البروج", 5800000, "جديد", "mahmoud_sales", "تفضل نصف تشطيب بأقساط مريحة."),
            ("TD-9023", "أ. باسم رؤوف", "01289012345", "الحي الثاني غرب", 4300000, "متابعة", "mohamed_ayman", "يبحث عن شقة 3 غرف جاهزة للسكن."),
            ("TD-8612", "د. أيمن الديب", "01011223344", "الحي الثامن", 4900000, "تم البيع", "mahmoud_sales", "تم توقيع العقد الابتدائي."),
            ("TD-9201", "أ. تامر يونس", "01559087654", "المنطقة الرابعة", 3400000, "جديد", "mohamed_ayman", "يرغب في تمويل عقاري بمقدم 35%."),
            ("TD-9150", "م. نبيل حشمت", "01008765123", "سوديك إيست", 9000000, "معاينة", "seif_eldin", "مستثمر يرغب في معاينة وحدتين نهاية الأسبوع."),
        ]

        for ref, name, phone, district, budget, st, sales_key, notes in leads_data:
            Lead.objects.create(
                ref_code=ref,
                client_name=name,
                client_phone=phone,
                interest_district=district,
                budget_egp=budget,
                status=st,
                assigned_sales=profiles[sales_key],
                notes=notes,
            )

        PhoneAccessRequest.objects.create(
            request_code="PR-2026-101",
            requested_by=profiles["mahmoud_sales"],
            target_type="UNIT",
            target_ref="FA100109",
            target_label="كمبوند البروج — شقة 165م² متشطبة",
            reason="عميل جاد جاهز لمعاينة الوحدة غداً الساعة 5 عصراً ويرغب في التأكد من موعد استلام المفتاح.",
            status="PENDING",
        )
        PhoneAccessRequest.objects.create(
            request_code="PR-2026-102",
            requested_by=profiles["mohamed_ayman"],
            target_type="UNIT",
            target_ref="MV209114",
            target_label="المعادي فيو — شقة بحديقة 158م²",
            reason="العميلة م. سارة العشري طلبت التفاوض على جدول الأقساط قبل تحديد موعد العربون.",
            status="PENDING",
        )
        PhoneAccessRequest.objects.create(
            request_code="PR-2026-103",
            requested_by=profiles["mahmoud_sales"],
            target_type="LEAD",
            target_ref="TD-9041",
            target_label="العميل محمد أحمد عبدالرحمن — كمبوند البروج",
            reason="تأكيد مكالمة التأهيل الأولي وإرسال عرض وحدات البروج عبر واتساب.",
            status="PENDING",
        )
        PhoneAccessRequest.objects.create(
            request_code="PR-2026-098",
            requested_by=profiles["mahmoud_sales"],
            target_type="LEAD",
            target_ref="TD-8820",
            target_label="العميل كريم طارق الجبالي — سوديك إيست",
            reason="تأكيد موعد معاينة سوديك إيست وإرسال اللوكيشن.",
            status="APPROVED",
            decided_by=profiles["eng_emad"],
            decided_at=timezone.now(),
        )

        sqc_data = [
            ("seif_eldin", 48, 34, 62, 19, 4, 31400000, 96),
            ("mahmoud_sales", 42, 29, 54, 15, 3, 18950000, 89),
            ("mohamed_ayman", 36, 24, 46, 12, 2, 12600000, 82),
        ]
        for sales_key, ads, data_entries, clients, visits, closed_deals, vol, score in sqc_data:
            SalesSqcMetric.objects.create(
                sales_profile=profiles[sales_key],
                ads=ads,
                data_entries=data_entries,
                clients=clients,
                visits=visits,
                closed_deals=closed_deals,
                sales_volume_egp=vol,
                sqc_score=score,
            )

        self.stdout.write(
            self.style.SUCCESS(
                "Seeded Top Deal Hub El Shorouk demo data: 18 units, 12 leads, 4 phone requests (3 pending), and SQC leaderboard."
            )
        )
