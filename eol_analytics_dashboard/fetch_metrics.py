# Python Standard Libraries
import os
import json
import logging
import requests
import six
from urllib.parse import quote

# Installed packages (via pip)
from django.conf import settings

from lms.djangoapps.grades.models import PersistentSubsectionGrade
from lms.djangoapps.grades.course_grade_factory import CourseGradeFactory

from .data_files import load_data_file
from .models import DataFile

logger = logging.getLogger(__name__)

# ==========================================
# Path API
# ==========================================
def get_api_headers():
    api_token = getattr(settings, "EOL_ANALYTICS_API_TOKEN", "")
    return {"accept": "application/json", "X-API-KEY": api_token}

def get_base_url():
    return getattr(settings, "EOL_ANALYTICS_API_URL", "").rstrip("/")

def check_api_availability():
    url = get_base_url() + "/"
    try:
        response = requests.get(url, timeout=5)
        response.raise_for_status()
        logger.warning("Successful connection to the API: %s", response.json())
        return True
    except Exception as e:
        logger.exception("Connection to the API failed: %s", str(e))
        return False

#  TAB acumulative monitoring
def get_api_cumulative_completion(course_id):
    url = "{}/metrics/overview/completion/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (cumulative completion): %s", str(e))
        return {}

def get_api_cumulative_time(course_id):
    url = "{}/metrics/overview/time/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (cumulative time): %s", str(e))
        return {}

#  TAB weekly monitoring
def get_api_weekly_dedication(course_id):
    url = "{}/metrics/weekly/dedication/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (weekly dedication): %s", str(e))
        return {}

def get_api_weekly_engagement(course_id):
    url = "{}/metrics/weekly/engagement/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (weekly engagement): %s", str(e))
        return {}

#  TAB activity per moddule
def get_api_section_dedication(course_id):
    url = "{}/metrics/structure/dedication/chapter/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (section dedication): %s", str(e))
        return {}

def get_api_sequential_dedication(course_id):
    url = "{}/metrics/structure/dedication/sequential/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (sequential dedication): %s", str(e))
        return {}

# TODO: Replace with real CALCULE
def get_api_grades_data(course_id):
    current_dir = os.path.dirname(os.path.abspath(__file__))
    metrics_path = os.path.join(current_dir, 'data', 'example_module.json')
    
    if not os.path.exists(metrics_path):
        return []

    with open(metrics_path, 'r', encoding='utf-8') as f:
        return json.load(f)
    
# def get_api_grades_data(course_id, use_mock_evals = False):
#     evaluaciones_data = []

#     if use_mock_evals:
#         all_mock_data = load_data_file(DataFile.EVALUACIONES, json.loads)
#         if all_mock_data is None:
#             logger.warning("Evaluaciones mock activas pero no hay JSON válido subido en el admin")
#             return evaluaciones_data

#         course_id_str = course_id

#         # Notas de todos los usuarios del JSON por evaluación (tipo, posición, nombre)
#         cohort = {}
#         for other_user in all_mock_data.values():
#             for eval_type, evaluaciones in other_user.get(course_id_str, {}).items():
#                 for idx, eval_item in enumerate(evaluaciones):
#                     key = (eval_type, idx, eval_item.get('name'))
#                     cohort.setdefault(key, []).append(eval_item.get('score_user'))

#         user_mock = all_mock_data.get(str(uid), {})
#         course_mock = user_mock.get(course_id_str, {})

#         if course_mock:
#             for eval_type, evaluaciones in course_mock.items():
#                 for idx, eval_item in enumerate(evaluaciones):
#                     scores = cohort.get((eval_type, idx, eval_item.get('name')), [])
#                     evaluaciones_data.append({
#                         'name': eval_item.get('name', 'Evaluación'),
#                         'eval_type': eval_type,
#                         'score_user': eval_item.get('score_user', 0),
#                         'score_median': eval_item.get('score_median', 0),
#                     })
#     else:
#         try:
#             import random
#             course_grade = CourseGradeFactory().read(user, course)

#             # Notas de todos los estudiantes por subsección (0-100)
#             cohort = {}
#             for usage_key, earned, possible in PersistentSubsectionGrade.objects.filter(
#                 course_id=course.id
#             ).values_list('usage_key', 'earned_graded', 'possible_graded'):
#                 if possible:
#                     cohort.setdefault(str(usage_key), []).append(earned / possible * 100)

#             for subsection in course_grade.subsection_grades.values():
#                 if subsection.format: 
#                     score_pct = (subsection.percent_graded * 100) if subsection.percent_graded else 0.0
                    
#                     random.seed(subsection.display_name)
#                     mediana_inventada = round(random.uniform(60.0, 90.0), 1)
#                     random.seed()

#                     scores = cohort.get(str(subsection.location), [])
#                     evaluaciones_data.append({
#                         'name': subsection.display_name, 
#                         'eval_type': subsection.format,
#                         'score_user': round(score_pct, 1),
#                         'score_median': mediana_inventada,
#                     })
#         except Exception as e:
#             logger.error("Error al calcular notas nativas: %s", str(e))
#     return evaluaciones_data

#  TAB videos
def get_api_video_visualization(course_id):
    url = "{}/metrics/video/visualization/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (video visualization): %s", str(e))
        return {}

# ==========================================
# JSON local
# ==========================================


def get_local_metrics_data():
    current_dir = os.path.dirname(os.path.abspath(__file__))
    metrics_path = os.path.join(current_dir, 'data', 'dashboard_data.json')
    
    if not os.path.exists(metrics_path):
        return []

    with open(metrics_path, 'r', encoding='utf-8') as f:
        return json.load(f)
