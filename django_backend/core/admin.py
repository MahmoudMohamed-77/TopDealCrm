from django.contrib import admin
from .models import (
    Lead,
    PhoneAccessRequest,
    PropertyUnit,
    SalesRangeAllocation,
    SalesSqcMetric,
    UserProfile,
)

admin.site.register(UserProfile)
admin.site.register(PropertyUnit)
admin.site.register(Lead)
admin.site.register(PhoneAccessRequest)
admin.site.register(SalesSqcMetric)
admin.site.register(SalesRangeAllocation)
