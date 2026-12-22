# Python Standard Libraries
import logging
import six

# Installed packages (via pip)
from django.conf import settings
from django.http import Http404, HttpResponse
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.translation import ugettext as _

# Edx dependencies
from lms.djangoapps.courseware.access import has_access
from lms.djangoapps.courseware.courses import get_course_with_access
from lms.djangoapps.instructor import permissions
from opaque_keys.edx.keys import CourseKey
from openedx.core.djangoapps.plugin_api.views import EdxFragmentView
from web_fragments.fragment import Fragment
from openedx.core.djangoapps.site_configuration import helpers as configuration_helpers

# Internal project dependencies
from .fetch_metrics import (
    get_api_cumulative_completion,
    get_api_cumulative_time,
    get_api_weekly_dedication,
    get_api_weekly_engagement,
    get_api_section_dedication,
    get_api_sequential_dedication,
    get_api_video_visualization,
    get_grades_data,
    check_api_availability
)
from .utils import get_lms_base_url

logger = logging.getLogger(__name__)


class EolAnalyticsDashboardFragmentView(EdxFragmentView):
    def render_to_fragment(self, request, course_id, **kwargs):
        course_key = CourseKey.from_string(course_id)
        course = get_course_with_access(request.user, "load", course_key)

        staff_access = bool(has_access(request.user, 'staff', course))
        data_researcher_access = request.user.has_perm(permissions.CAN_RESEARCH, course_key)
        if not (staff_access or data_researcher_access):
            raise Http404()

        context = self.get_context(request, course_id, course, course_key)

        html = render_to_string('eol_analytics_dashboard/analytics_dashboard_fragment.html', context)
        return Fragment(html)
    
    def render_standalone_response(self, request, fragment, **kwargs):
        return HttpResponse(fragment.content)

    def get_context(self, request, course_id, course, course_key):
        current_username = request.user.username
        user_name = request.user.profile.name if hasattr(request.user, 'profile') else current_username

        logger.info("EOL Analytics - username=%s", user_name)

        # course_id = "course-v1:eol+VET-GU18-19+2026_1_1"
        
        lms_base = configuration_helpers.get_value(
            'EOL_ANALYTICS_DASHBOARD_LMS_URL_JUMP',
            get_lms_base_url())

        use_evaluations_files = getattr(settings, 'EOL_ANALYTICS_DASHBOARD_USE_EVALUATIONS_FILES', True)

        # No data by default: if the API is not available the charts show "data not available".
        general_data_cumulative_completion = None
        general_data_cumulative_time = None
        weekly_dedication_data = None
        weekly_engagement_data = None
        section_dedication_data = None
        sequential_dedication_data = None
        subsection_grades_data = None
        video_visualization_data = None

        api_availability = check_api_availability()
        if api_availability:
            general_data_cumulative_completion = get_api_cumulative_completion(course_id)
            general_data_cumulative_time = get_api_cumulative_time(course_id)
            weekly_dedication_data = get_api_weekly_dedication(course_id)
            weekly_engagement_data = get_api_weekly_engagement(course_id)
            section_dedication_data = get_api_section_dedication(course_id)
            sequential_dedication_data = get_api_sequential_dedication(course_id)
            subsection_grades_data = get_grades_data(course_id, use_evaluations_files)
            # UseOnly one api fro two video chart data
            video_visualization_data = get_api_video_visualization(course_id)
   
        context = {
            "course": course,
            "course_id":course_id,
            'page_url': reverse('analytics_dashboard_view', kwargs={'course_id': six.text_type(course_key)}),
            "content": None,
            "max_unit": None,
            "cumulative_completion_data": general_data_cumulative_completion,
            "cumulative_time_data": general_data_cumulative_time,
            "weekly_dedication_data": weekly_dedication_data,
            "weekly_engagement_data": weekly_engagement_data,
            "section_dedication_data": section_dedication_data,
            "subsection_grades_data": subsection_grades_data,
            "sequential_dedication_data": sequential_dedication_data,
            "video_visualization_data": video_visualization_data,
            "video_interaction_data": video_visualization_data,
            "lms_base":lms_base
        }

        CHART_IDS = [
            'completitud-acumulada', 'tiempo-acumulado',
            'dedicacion-semanal', 'participacion-semanal',
            'dedicacion-seccion', 'dedicacion-subseccion', 'calificaciones-subseccion',
            'visualizacion-videos','interaccion-videos'
        ]

        context['chart_bodies'] = {
            chart_id: render_to_string(
                'eol_analytics_dashboard/tabs/_chart_body.html', {'chart_id': chart_id})
            for chart_id in CHART_IDS
        }

        context['general_monitoring_fragment'] = render_to_string(
            'eol_analytics_dashboard/tabs/general_monitoring.html', context)
        context['activity_per_week_fragment'] = render_to_string(
            'eol_analytics_dashboard/tabs/activity_per_week.html', context)
        context['activity_per_module_fragment'] = render_to_string(
            'eol_analytics_dashboard/tabs/activity_per_module.html', context)
        context['videos_fragment'] = render_to_string(
            'eol_analytics_dashboard/tabs/videos.html', context)

        return context
