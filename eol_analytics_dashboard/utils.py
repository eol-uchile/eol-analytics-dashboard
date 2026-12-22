"""
Helpers of eol_analytics_dashboard.

They build the structure of the grades chart ("Calificaciones por subsección") from the mock JSON uploaded in
the admin panel or from the native grades of Open edX. fetch_metrics.get_grades_data only chooses between them.
"""
# Python Standard Libraries
import json
import logging
import six

# Installed packages (via pip)
from django.conf import settings
from django.db.models import Avg, Count, ExpressionWrapper, F, FloatField

# Edx dependencies
from common.djangoapps.student.models import CourseAccessRole, CourseEnrollment
from common.djangoapps.course_modes.models import CourseMode
from lms.djangoapps.grades.models import PersistentSubsectionGrade
from opaque_keys.edx.keys import CourseKey
from xmodule.modulestore.django import modulestore

# Internal project dependencies
from .data_files import load_data_file
from .models import DataFile

logger = logging.getLogger(__name__)

def get_lms_base_url():
    """
    Return the base URL of the LMS without the trailing slash (e.g. "https://lms.example.com").
    It is read from settings.LMS_ROOT_URL and is used to build the links to the course blocks.
    """
    return settings.LMS_ROOT_URL.rstrip('/')

def get_course_students(course_id):
    """
    Active students of a course: no staff, no superusers, no course access roles.
    Only the enrollment modes configured for the course are considered.
    """
    course_key = CourseKey.from_string(str(course_id))
    course_modes = [
        mode.slug for mode in CourseMode.modes_for_course(course_key, include_expired=True)
    ]

    return (
        CourseEnrollment.objects
        .filter(
            course_id=course_key,
            is_active=True,
            mode__in=course_modes,
            user__is_staff=False,
            user__is_superuser=False,
        )
        .exclude(user_id__in=CourseAccessRole.objects.values('user_id'))
        .select_related('user')
        .order_by('mode', 'user__username')
    )
def get_mock_grades_data(course_id):
    """
    Return the structure of the course from the mock JSON uploaded in the admin panel.

    The course id can be a CourseKey or a string. It returns an empty dict when there is no valid JSON,
    or when the JSON has no data for the course.
    """
    all_mock_data = load_data_file(DataFile.EVALUACIONES, json.loads)
    if all_mock_data is None:
        logger.warning("Mock assessments are active, but no valid JSON has been uploaded to the admin panel")
        return {}

    course_id_str = six.text_type(course_id)   # It can be a CourseKey or a string

    # The first level of the JSON is literally called "course_id".
    course_data = (all_mock_data.get("course_id") or {}).get(course_id_str)
    if not course_data:
        logger.warning("No mock assessments for course %s", course_id_str)
        return {}
    # Returns {"chapters": {"1": {...}, "2": {...}}}, which is what the chart reads.
    return course_data.get("structure") or {}


def get_native_grades_data(course_id):
    """
    Build the structure of the grades chart from the native grades of Open edX.

    Only the graded subsections are included. Each one has the average grade and the response rate of the
    students of the course. Chapters without graded subsections are left out.
    """
    course_key = CourseKey.from_string(str(course_id))
    student_ids = list(get_course_students(course_key).values_list('user_id', flat=True))
    stats = get_subsection_stats(course_key, student_ids)

    chapters = {}
    course = modulestore().get_course(course_key, depth=2)
    for chapter in course.get_children():
        sequentials = get_chapter_sequentials(chapter, len(chapters) + 1, course_key, stats, len(student_ids))
        if sequentials:
            chapters[str(len(chapters) + 1)] = {
                'chapter_id': str(chapter.location),
                'chapter_name': chapter.display_name,
                'sequentials': sequentials,
            }
    return {'chapters': chapters}


def get_subsection_stats(course_key, student_ids):
    """
    Return the grade statistics of each subsection, indexed by the usage key (as a string).

    Each value has "average" (average percentage of the students that answered) and "answered" (number of
    students that answered). It makes one query and returns an empty dict when there are no students.
    """
    if not student_ids:
        return {}
    rows = (
        PersistentSubsectionGrade.objects
        .filter(
            course_id=course_key,
            user_id__in=student_ids,
            first_attempted__isnull=False,
            possible_graded__gt=0,
        )
        .annotate(percent=ExpressionWrapper(
            F('earned_graded') * 100.0 / F('possible_graded'), output_field=FloatField()
        ))
        .values('usage_key')
        .annotate(average=Avg('percent'), answered=Count('user_id', distinct=True))
    )
    return {str(row['usage_key']): row for row in rows}


def get_chapter_sequentials(chapter, chapter_number, course_key, stats, total_students):
    """
    Return the graded subsections of a chapter, numbered "<chapter>.<subsection>".

    The numbers keep the order of the course, and the keys of the result are those numbers.
    """
    graded = [sequential for sequential in chapter.get_children() if sequential.graded]
    sequentials = {}
    for index, sequential in enumerate(graded, start=1):
        row = stats.get(str(sequential.location.map_into_course(course_key)), {})
        sequentials[f'{chapter_number}.{index}'] = build_sequential(sequential, row, total_students)
    return sequentials


def build_sequential(sequential, row, total_students):
    """
    Build the entry of one subsection in the format of the grades chart.

    The chart draws one bar per subsection: "grade_average" is the average grade (0-100) of the students that
    answered it and "response_rate" is the percentage of the students of the course that answered it.
    """
    response_rate = round(100.0 * row.get('answered', 0) / total_students, 1) if total_students else 0
    return {
        'sequential_id': str(sequential.location),
        'sequential_name': sequential.display_name,
        'chart_data': {
            'grade_average': round(row.get('average') or 0, 1),
            'response_rate': response_rate,
        },
    }
