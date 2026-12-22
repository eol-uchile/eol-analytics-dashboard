# -*- coding: utf-8 -*-
# Installed packages (via pip)
from django.contrib import admin

# Internal project dependencies
from .models import DataFile

@admin.register(DataFile)
class DataFileAdmin(admin.ModelAdmin):
    list_display = ('key', 'file', 'uploaded_at')
    list_filter = ('key',)
