# -*- coding: utf-8 -*-
from django.db import models


class DataFile(models.Model):
    """Temporary data files uploaded via the admin panel. For each key, the most recently uploaded file is used."""
    EVALUACIONES = 'evaluaciones'
    KEY_CHOICES = (
        (EVALUACIONES, 'Evaluaciones mock (JSON)'),
    )

    key = models.CharField(max_length=50, choices=KEY_CHOICES)
    file = models.FileField(upload_to='eol_analitycs_dashboard/data_files/')
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-uploaded_at',)
        verbose_name = 'archivo de datos'
        verbose_name_plural = 'archivos de datos'

    def __str__(self):
        return '{}: {}'.format(self.key, self.file.name)
