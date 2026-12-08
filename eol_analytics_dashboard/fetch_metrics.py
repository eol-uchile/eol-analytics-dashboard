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

# TODO: Replace with real API
# def get_api_video_interaction(course_id):
#     url = "{}/metrics/video/interaction/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
#     try:
#         response = requests.get(url, headers=get_api_headers(), timeout=15)
#         response.raise_for_status()
#         return response.json()
#     except Exception as e:
#         logger.exception("ERROR API (video interaction): %s", str(e))
#         return {}

# -*- coding: utf-8 -*-
"""
API call for the chart "Interacción con los videos" (Videos tab).

While the endpoint is not ready, USE_EXAMPLE_VIDEO_INTERACTION_DATA = True makes the function return
the example data defined below (VIDEO_INTERACTION_EXAMPLE_DATA), without any request.
Set it to False to call the real API again.

Structure: chapters -> sequentials -> verticals -> blocks. In every block, chart_data has
  view_percentage      percentage of students who watched the video (bars, left axis)
  interaction_average  average number of interactions (line, right axis)
"""
import copy


# True: return the example data below. False: call the real API.
USE_EXAMPLE_VIDEO_INTERACTION_DATA = True

VIDEO_INTERACTION_EXAMPLE_DATA = { 'chapters': { '1': { 'chapter_id': 'block-v1:eol+2030+type@chapter+block@9cd7977de3d7427384b6f10d28f10f85',
                       'chapter_name': 'A. Bienvenida e inducción',
                       'sequentials': { '1.1': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@084d115f909e419f81b22cf0859bf510',
                                                 'sequential_name': 'Presentación del curso',
                                                 'verticals': { '1.1.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@d000ac05d27f4b05af6dfd687aa1a8e5',
                                                                           'vertical_name': 'Veamos un caso',
                                                                           'blocks': { '1.1.2.2': { 'block_id': 'block-v1:eol+2030+type@video+block@b40693a87ab3427580152f134e66ac32',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 7}}}},
                                                                '1.1.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@e8405584a0a94f89ae51e2b9ab625001',
                                                                           'vertical_name': 'Nuestro curso',
                                                                           'blocks': { '1.1.4.2': { 'block_id': 'block-v1:eol+2030+type@video+block@a2cd3d6f134b4d7d9d37b560bca013b2',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 2,
                                                                                                                    'interaction_average': 2}}}},
                                                                '1.1.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@68eb85b3beb24839a26cf80b851694e4',
                                                                           'vertical_name': 'Metodología '
                                                                                            'docente',
                                                                           'blocks': { '1.1.6.2': { 'block_id': 'block-v1:eol+2030+type@video+block@a44cdaf6644c4f8db57d04d35022ebaf',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}}}}}},
                '2': { 'chapter_id': 'block-v1:eol+2030+type@chapter+block@42957bb04b5d483cb6021294cc598460',
                       'chapter_name': 'B. Funciones gerenciales (RA1)',
                       'sequentials': { '2.2': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@75336075f34c4547b6cf1d84945d1a5a',
                                                 'sequential_name': 'Sem 2. Formación de los equipos',
                                                 'verticals': { '2.2.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@8761fe6256a64016957c4e5a653cd68a',
                                                                           'vertical_name': 'Equipos '
                                                                                            'eficaces',
                                                                           'blocks': { '2.2.2.2': { 'block_id': 'block-v1:eol+2030+type@video+block@84d5936326de4fbf9da369f05dedb418',
                                                                                                    'block_name': '2.2 '
                                                                                                                  'Equipos '
                                                                                                                  'eficaces',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '2.3': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@3ed534466b1949d19f2a1d6b77526ab5',
                                                 'sequential_name': 'Sem 3. Organizaciones y funciones '
                                                                    'gerenciales',
                                                 'verticals': { '2.3.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@cdc5cdaadae14613b0a533d421dd94e7',
                                                                           'vertical_name': 'Las '
                                                                                            'organizaciones',
                                                                           'blocks': { '2.3.2.2': { 'block_id': 'block-v1:eol+2030+type@video+block@10f10a67e5fa41298a29cad4cf3d1843',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 12,
                                                                                                                    'interaction_average': 17}}}},
                                                                '2.3.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@5a06fc1fa30644cca2a07dff7f5e0319',
                                                                           'vertical_name': 'La/el gerente',
                                                                           'blocks': { '2.3.4.2': { 'block_id': 'block-v1:eol+2030+type@video+block@02eae9e3f30b40359ebf7caa53478be5',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 24,
                                                                                                                    'interaction_average': 30}}}},
                                                                '2.3.5': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@bd2d4b6d9b214d65b5c8e27b31f3fd41',
                                                                           'vertical_name': 'Funciones '
                                                                                            'gerenciales',
                                                                           'blocks': { '2.3.5.2': { 'block_id': 'block-v1:eol+2030+type@video+block@ef57b870c6e44233bb90b490e211c496',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '2.4': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@3d3f6511af674761a7bacc1cf407960b',
                                                 'sequential_name': 'Sem 4. Toma de decisiones',
                                                 'verticals': { '2.4.1': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@ec8f30ae15c84fa19b3acdac5dc508a8',
                                                                           'vertical_name': 'Introducción: '
                                                                                            'La toma de '
                                                                                            'decisión',
                                                                           'blocks': { '2.4.1.2': { 'block_id': 'block-v1:eol+2030+type@video+block@7e02571569b648e7aa930744b672a312',
                                                                                                    'block_name': 'Introducción',
                                                                                                    'chart_data': { 'view_percentage': 27,
                                                                                                                    'interaction_average': 36}}}},
                                                                '2.4.11': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@1cb422b9c3e141a4943bf6f3df273b62',
                                                                            'vertical_name': '4.5 '
                                                                                             'Racionalidad '
                                                                                             'limitada',
                                                                            'blocks': { '2.4.11.2': { 'block_id': 'block-v1:eol+2030+type@video+block@5e9d29e27baa4660bc399755810018cd',
                                                                                                      'block_name': 'Video',
                                                                                                      'chart_data': { 'view_percentage': 0,
                                                                                                                      'interaction_average': 0}}}},
                                                                '2.4.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@d0148ec497a049f5a2e7473889d79e2b',
                                                                           'vertical_name': '4.1 Proceso de '
                                                                                            'toma de '
                                                                                            'decisión',
                                                                           'blocks': { '2.4.3.2': { 'block_id': 'block-v1:eol+2030+type@video+block@5edc048410644d798f7295464c8bc0fd',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}},
                                                                '2.4.5': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@689220cfa54a4314ba6cf263a651ca0a',
                                                                           'vertical_name': '4.2 Quiebre (o '
                                                                                            'problema)',
                                                                           'blocks': { '2.4.5.2': { 'block_id': 'block-v1:eol+2030+type@video+block@91152f6bb97444d8b17407a5627830d4',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 13,
                                                                                                                    'interaction_average': 18}}}},
                                                                '2.4.7': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@3ad5338cba3f426db19e490017e3674b',
                                                                           'vertical_name': '4.3 Solución '
                                                                                            'óptima',
                                                                           'blocks': { '2.4.7.2': { 'block_id': 'block-v1:eol+2030+type@video+block@2a704525d18b4466baa40edaa3c7b8cc',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '2.4.9': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@92b6f9199c174f0caca4b5977e260c24',
                                                                           'vertical_name': '4.4 Criterios '
                                                                                            'de decisión',
                                                                           'blocks': { '2.4.9.2': { 'block_id': 'block-v1:eol+2030+type@video+block@f0515abb0b57496ea4945005dc65c19f',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}}}},
                '3': { 'chapter_id': 'block-v1:eol+2030+type@chapter+block@1fb740c866964b9ab588a86571aef12e',
                       'chapter_name': 'C. Economía básica',
                       'sequentials': { '3.1': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@15f6e3837f4b4d718ec385124861eb9c',
                                                 'sequential_name': 'Sem 13. Mercados competitivos',
                                                 'verticals': { '3.10.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@a9eac31c7539457bb2d85e36efe9eb82',
                                                                            'vertical_name': '13.1 '
                                                                                             'Maximización '
                                                                                             'de utilidades',
                                                                            'blocks': { '3.10.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@58e2bddde65d499fb44207498b048cf7',
                                                                                                      'block_name': 'Video',
                                                                                                      'chart_data': { 'view_percentage': 0,
                                                                                                                      'interaction_average': 0}}}}}},
                                        '3.2': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@025adec270644b0cbf9251e8ca3a8656',
                                                 'sequential_name': 'Sem 5. El problema económico',
                                                 'verticals': { '3.2.10': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@9d8744de34ca4e72b5ad6734c59a1e05',
                                                                            'vertical_name': 'Pregunta de '
                                                                                             'estudio',
                                                                            'blocks': { '3.2.10.2': { 'block_id': 'block-v1:eol+2030+type@video+block@3633ba8cc46a4803996dfb9104ae9813',
                                                                                                      'block_name': 'Video',
                                                                                                      'chart_data': { 'view_percentage': 20,
                                                                                                                      'interaction_average': 40}}}},
                                                                '3.2.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@523b809cabed44da84e1e66c325a626e',
                                                                           'vertical_name': 'El problema '
                                                                                            'económico',
                                                                           'blocks': { '3.2.2.2': { 'block_id': 'block-v1:eol+2030+type@video+block@a20f9f7634b24639a82fc737072a0880',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}},
                                                                '3.2.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@0c2d961953ec4866a5652e8349c87565',
                                                                           'vertical_name': 'Conceptos',
                                                                           'blocks': { '3.2.4.3': { 'block_id': 'block-v1:eol+2030+type@video+block@1c11e868787c4bb19ea77c0272287d87',
                                                                                                    'block_name': 'Frontera '
                                                                                                                  'de '
                                                                                                                  'posibilidades '
                                                                                                                  'de '
                                                                                                                  'producción',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '3.2.5': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@76d00d0e41674f5ea4befe2acd2af807',
                                                                           'vertical_name': 'Eficiencia',
                                                                           'blocks': { '3.2.5.2': { 'block_id': 'block-v1:eol+2030+type@video+block@e5a902ad63ce470bbab6c7ba3641058e',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 1}}}},
                                                                '3.2.7': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@dfadbfd6da7c4d30ac8c0f526fbe4efc',
                                                                           'vertical_name': 'Costo de '
                                                                                            'oportunidad',
                                                                           'blocks': { '3.2.7.2': { 'block_id': 'block-v1:eol+2030+type@video+block@01dc1962ed65448599a5cf442cbbeb9a',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 21,
                                                                                                                    'interaction_average': 34}}}},
                                                                '3.2.8': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@d924559782264711994a6e60aa8e22dc',
                                                                           'vertical_name': 'Crecimiento '
                                                                                            'económico',
                                                                           'blocks': { '3.2.8.2': { 'block_id': 'block-v1:eol+2030+type@video+block@1b0691b2032142afa0291ba5a43a6180',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 7,
                                                                                                                    'interaction_average': 8}}}}}},
                                        '3.3': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@18d5f732d2a4453099a50b617e6625f2',
                                                 'sequential_name': 'Sem 6. Bienestar y economía',
                                                 'verticals': { '3.3.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@810963d9b292426f84b27b18dbe8acd2',
                                                                           'vertical_name': '6.1 Economía y '
                                                                                            'bienestar',
                                                                           'blocks': { '3.3.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@38415d7319f948eebafcc254e3e13050',
                                                                                                    'block_name': 'Bienestar '
                                                                                                                  'y '
                                                                                                                  'producto',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 1}}}},
                                                                '3.3.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@c7d88df7e8594ee9b01d61f61ab45d92',
                                                                           'vertical_name': '6.2 '
                                                                                            'Macroeconomía',
                                                                           'blocks': { '3.3.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@25a934505fb64b01ae2ed94eb354ca3d',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 5,
                                                                                                                    'interaction_average': 8}}}},
                                                                '3.3.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@cf7cc32b7afb4d9ba554f4fd759763e9',
                                                                           'vertical_name': '6.3 La economía '
                                                                                            'en una Isla',
                                                                           'blocks': { '3.3.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@f9fbe61e0b4c4736913aab7bd4664ffd',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '3.4': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@79876db33798411d8cd44c96b7c18338',
                                                 'sequential_name': 'Sem 7. El modelo de negocios - 1ª parte',
                                                 'verticals': { '3.4.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@1bf688eb978046f8a1823ac0d7a193d3',
                                                                           'vertical_name': '7.1 Modelos de '
                                                                                            'negocio',
                                                                           'blocks': { '3.4.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@ef0c292b2aa44415a44e972df69f2c26',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '3.4.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@d9558b714b094c598ddd011435b8efa6',
                                                                           'vertical_name': '7.2 Propuesta '
                                                                                            'de valor',
                                                                           'blocks': { '3.4.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@3d6b1e6ef70540a7a10b755f9a8f12eb',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '3.4.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@804cf8dd67ac4b0bad4ee052725cd033',
                                                                           'vertical_name': '7.3 Captura de '
                                                                                            'valor',
                                                                           'blocks': { '3.4.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@6dbf012fb5354018a99abd56c86cda62',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 4}}}}}},
                                        '3.5': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@eea8b269938243c4aa6a015547c7c84e',
                                                 'sequential_name': 'Sem 8. El modelo de negocios - 2ª parte',
                                                 'verticals': { '3.5.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@bcf2a09378424ed880072089d611bfc5',
                                                                           'vertical_name': '8.4 Creación de '
                                                                                            'valor',
                                                                           'blocks': { '3.5.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@33df7e0d819746e191f9c954bc4ff0ea',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 2,
                                                                                                                    'interaction_average': 3}}}},
                                                                '3.5.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@8e2b477e89d54deba92358f17db2a685',
                                                                           'vertical_name': '8.5 Flujo de '
                                                                                            'dinero',
                                                                           'blocks': { '3.5.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@32d67570833b48d1a74b1a655e529fb8',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 4,
                                                                                                                    'interaction_average': 14}}}},
                                                                '3.5.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@fb05077ed3804deead09d2019f600d49',
                                                                           'vertical_name': '8.6 Ejemplo de '
                                                                                            'Canvas',
                                                                           'blocks': { '3.5.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@4d245977117d46f7a645ccceabeaa715',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '3.6': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@9fc7a429147140a9a8b841a0cd761234',
                                                 'sequential_name': 'Sem 9. Principios de demanda y oferta',
                                                 'verticals': { '3.6.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@62e27b87bc6e4f8381949b60c6d5bc82',
                                                                           'vertical_name': '9.1 Mercado y '
                                                                                            'precio',
                                                                           'blocks': { '3.6.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@dcb7cdbcbd9948a1a33b198bc1bfe6ec',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 2}}}},
                                                                '3.6.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@384c55fb4c9146d093be18edeed76996',
                                                                           'vertical_name': '9.2 Curva de '
                                                                                            'demanda',
                                                                           'blocks': { '3.6.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@d62da7b6c30d4c85b70ef940a4ceaa60',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 3,
                                                                                                                    'interaction_average': 5}}}},
                                                                '3.6.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@49f1ee67bb7f4307959de0886981f650',
                                                                           'vertical_name': '9.3 Curva de '
                                                                                            'oferta',
                                                                           'blocks': { '3.6.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@a68c2246dafc4953872997b77bb4501c',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 5}}}}}},
                                        '3.7': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@79fd308bd9bf485fbf51ed3755c46831',
                                                 'sequential_name': 'Sem 10. Equilibrio de mercado y '
                                                                    'aplicaciones',
                                                 'verticals': { '3.7.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@201d2d8cc3104556b36c52dbcf5711d7',
                                                                           'vertical_name': '10.1 Equilibrio '
                                                                                            'de mercado',
                                                                           'blocks': { '3.7.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@be81d3433df04f5884146a58869358ab',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 1}}}},
                                                                '3.7.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@eee7c8313fd64502a9a6d373ea069e64',
                                                                           'vertical_name': '10.2 '
                                                                                            'Desplazamiento '
                                                                                            'de la oferta y '
                                                                                            'demanda',
                                                                           'blocks': { '3.7.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@cde80b02467944399f85d79e3a1325ee',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '3.7.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@d8f17c56b9894f0db78df2fc000ee0ef',
                                                                           'vertical_name': '10.3 '
                                                                                            'Elasticidad de '
                                                                                            'oferta',
                                                                           'blocks': { '3.7.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@0e6f287d4ade49c0ac45cc0b259bf64d',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '3.7.8': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@510a7d5b49124c37b054fe4c98e4558d',
                                                                           'vertical_name': '10.4 '
                                                                                            'Elasticidad de '
                                                                                            'demanda',
                                                                           'blocks': { '3.7.8.1': { 'block_id': 'block-v1:eol+2030+type@video+block@772ca82230934210b6e5ea0d6d1a9ffb',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '3.8': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@601297287129436f9b1e322f165053cb',
                                                 'sequential_name': 'Sem 11. Análisis de costos',
                                                 'verticals': { '3.8.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@5725364b944744888585922a26d98ebe',
                                                                           'vertical_name': '11.1 Ingreso '
                                                                                            'costo y '
                                                                                            'utilidad',
                                                                           'blocks': { '3.8.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@15414785c26c4d45bb249a837cf43833',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 7,
                                                                                                                    'interaction_average': 9}}}},
                                                                '3.8.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@ed1b421019f94027b51b47503527f624',
                                                                           'vertical_name': '11.2 Costo fijo '
                                                                                            'y costo '
                                                                                            'variable',
                                                                           'blocks': { '3.8.3.1': { 'block_id': 'block-v1:eol+2030+type@video+block@3fddc1abf05c4544a572f1f7571e2e63',
                                                                                                    'block_name': '9.1 '
                                                                                                                  'Costos '
                                                                                                                  'fijos '
                                                                                                                  'y '
                                                                                                                  'costos '
                                                                                                                  'variables',
                                                                                                    'chart_data': { 'view_percentage': 7,
                                                                                                                    'interaction_average': 15}}}},
                                                                '3.8.5': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@8d9dc8761fe9480d9ab49ea6f93ea46d',
                                                                           'vertical_name': '11.3 Costo '
                                                                                            'medio',
                                                                           'blocks': { '3.8.5.1': { 'block_id': 'block-v1:eol+2030+type@video+block@3300a0f218cc401781dcc7c553d83807',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 4}}}},
                                                                '3.8.7': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@496377a8c06a4aaaa82667bb1c521472',
                                                                           'vertical_name': '11.4 Costo '
                                                                                            'marginal',
                                                                           'blocks': { '3.8.7.1': { 'block_id': 'block-v1:eol+2030+type@video+block@7756b594f3784ba5a8534b7f8f79e541',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '3.9': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@22284ad67a284d369da1814add2aa2fa',
                                                 'sequential_name': 'Sem 12. Función de producción y costos',
                                                 'verticals': { '3.9.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@0f729303d7194ff799100047f84a5698',
                                                                           'vertical_name': '12.1 Costo '
                                                                                            'marginal y '
                                                                                            'función de '
                                                                                            'producción',
                                                                           'blocks': { '3.9.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@a105d4129ffc42ac83565099e528d2d0',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 2}}}},
                                                                '3.9.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@406a356f2266498cbfe489013959c9ef',
                                                                           'vertical_name': '12.2 Costo '
                                                                                            'marginal y '
                                                                                            'rendimientos '
                                                                                            'decrecientes',
                                                                           'blocks': { '3.9.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@d324c75e75c146c8916704ac8b8b5d53',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 4,
                                                                                                                    'interaction_average': 9}}}}}}}},
                '4': { 'chapter_id': 'block-v1:eol+2030+type@chapter+block@f82ade184991453e83f29b1fa8795381',
                       'chapter_name': 'Semestre de primavera',
                       'sequentials': { '4.1': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@7f8a793615214b9daa25e1af423f8f72',
                                                 'sequential_name': 'Presentación del semestre de primavera',
                                                 'verticals': { '4.1.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@db0fbbd8021347f4a19954d589917ca5',
                                                                           'vertical_name': 'Metodología '
                                                                                            'docente',
                                                                           'blocks': { '4.1.3.2': { 'block_id': 'block-v1:eol+2030+type@video+block@f97e09298a7848aa9cdd9fad86bee502',
                                                                                                    'block_name': 'Aula '
                                                                                                                  'invertida',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}}}},
                '5': { 'chapter_id': 'block-v1:eol+2030+type@chapter+block@ac7708071bc14c32b9cc45ebb4ebe911',
                       'chapter_name': 'D. Planificación',
                       'sequentials': { '5.1': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@7b2437ece47e4adda38e40eb16f4c6a7',
                                                 'sequential_name': 'Sem 16. Herramientas de planificación',
                                                 'verticals': { '5.1.1': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@50816fbba2b9438d8048cee4263d9a77',
                                                                           'vertical_name': '16.1 El plan',
                                                                           'blocks': { '5.1.1.1': { 'block_id': 'block-v1:eol+2030+type@video+block@ed0fe4d01547433e9d29e463b27930d5',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}},
                                                                '5.1.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@89d650acaf1e485e8040ce94a09ab11b',
                                                                           'vertical_name': '16.1.2. El '
                                                                                            'presupuesto',
                                                                           'blocks': { '5.1.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@f56567c2db424403bf35e576d6eacf76',
                                                                                                    'block_name': '14.1.2 '
                                                                                                                  'El '
                                                                                                                  'presupuesto',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '5.1.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@ba8564041d1d48379d1438a0f40b7a9e',
                                                                           'vertical_name': '16.1.3. Los '
                                                                                            'costos de un '
                                                                                            'plan',
                                                                           'blocks': { '5.1.3.1': { 'block_id': 'block-v1:eol+2030+type@video+block@219406f8d1e4452d9ed6c09e69f9cd4d',
                                                                                                    'block_name': '14.1.3. '
                                                                                                                  'Los '
                                                                                                                  'costos '
                                                                                                                  'de '
                                                                                                                  'un  '
                                                                                                                  'plan',
                                                                                                    'chart_data': { 'view_percentage': 2,
                                                                                                                    'interaction_average': 5}}}},
                                                                '5.1.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@171bcc6452874287bbd129a68081c20b',
                                                                           'vertical_name': '16.2 Carta '
                                                                                            'Gantt',
                                                                           'blocks': { '5.1.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@432c8903d99a4503801b5061d2618362',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}}}},
                                        '5.2': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@65330afb8c7e447f91b5a1857aedd2c4',
                                                 'sequential_name': 'Sem 17. Planificación estratégica',
                                                 'verticals': { '5.2.11': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@5a47e26659e6425b970bc81b64a6ef18',
                                                                            'vertical_name': '17.2.5 Plan '
                                                                                             'estratégico',
                                                                            'blocks': { '5.2.11.1': { 'block_id': 'block-v1:eol+2030+type@video+block@8d22d3a14bfd4b868ff8fea3e92a5246',
                                                                                                      'block_name': 'Video',
                                                                                                      'chart_data': { 'view_percentage': 1,
                                                                                                                      'interaction_average': 6}}}},
                                                                '5.2.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@70c03e71cdcf43df862aeac9e102d74c',
                                                                           'vertical_name': '17.1.1 El rol '
                                                                                            'de la '
                                                                                            'planificación',
                                                                           'blocks': { '5.2.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@5abf706bffa64d20b4fb355b25958576',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 1}}}},
                                                                '5.2.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@634a20b678074926ad96be03d5993fb1',
                                                                           'vertical_name': '17.1.2 El plan '
                                                                                            'estratégico',
                                                                           'blocks': { '5.2.3.1': { 'block_id': 'block-v1:eol+2030+type@video+block@704dd779b5bb423680ddfeb092c8f423',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 2,
                                                                                                                    'interaction_average': 3}}}},
                                                                '5.2.5': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@e2b3099ea42b4eb292790e043c385e37',
                                                                           'vertical_name': '17.2. La '
                                                                                            'estrategia y el '
                                                                                            'plan '
                                                                                            'estratégico',
                                                                           'blocks': { '5.2.5.2': { 'block_id': 'block-v1:eol+2030+type@video+block@bd6ce02e06e140459046b4c349ecdd14',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '5.2.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@27c8af068f0a41dfa782d25111ef60fc',
                                                                           'vertical_name': '17.2.2. Un '
                                                                                            'ejemplo de '
                                                                                            'visión y misión',
                                                                           'blocks': { '5.2.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@dfdabe3431ae45d0b6655779347f4770',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}},
                                                                '5.2.8': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@d02f0e5be02949f9bda99113ecf1a2fc',
                                                                           'vertical_name': '17.2.3 '
                                                                                            'Estrategias '
                                                                                            'genéricas',
                                                                           'blocks': { '5.2.8.1': { 'block_id': 'block-v1:eol+2030+type@video+block@778cc9aba21e4818902337b921aeccbf',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 3}}}},
                                                                '5.2.9': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@9c29de59cb4546e3ad408367930fe66a',
                                                                           'vertical_name': '17.2.4 Análisis '
                                                                                            'FODA',
                                                                           'blocks': { '5.2.9.1': { 'block_id': 'block-v1:eol+2030+type@video+block@5fd7970a91c94b4f8f6e12eabe65d5f6',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 1}}}}}}}},
                '6': { 'chapter_id': 'block-v1:eol+2030+type@chapter+block@d831e8c6ec334f1ba837bef4c9cdd9b1',
                       'chapter_name': 'E. Proyectos de inversión',
                       'sequentials': { '6.2': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@8c406a623ef84931aedac759d6912d4f',
                                                 'sequential_name': 'Sem 18. Formulación y evaluación de '
                                                                    'proyectos',
                                                 'verticals': { '6.2.1': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@ffbdaa6ece364087aa09265240615042',
                                                                           'vertical_name': '18.1. '
                                                                                            'Introducción a '
                                                                                            'la formulación',
                                                                           'blocks': { '6.2.1.1': { 'block_id': 'block-v1:eol+2030+type@video+block@9c066765e6b149e6b862de10b6dca3e3',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 1}}}},
                                                                '6.2.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@586a59ebbae946da8c40491d74a9191d',
                                                                           'vertical_name': '18.2. Los '
                                                                                            'estudios de un '
                                                                                            'proyecto',
                                                                           'blocks': { '6.2.3.1': { 'block_id': 'block-v1:eol+2030+type@video+block@2e47b24ee27c4cb18d8245ab2ef22106',
                                                                                                    'block_name': 'Estudios '
                                                                                                                  'de '
                                                                                                                  'un '
                                                                                                                  'proyecto',
                                                                                                    'chart_data': { 'view_percentage': 9,
                                                                                                                    'interaction_average': 14}}}}}},
                                        '6.3': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@f4826f33cd744fad8256e794e3bd13a7',
                                                 'sequential_name': 'Sem 19. Estudio de mercado',
                                                 'verticals': { '6.3.1': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@09637956279f4a85926b01aec55fee8a',
                                                                           'vertical_name': '19.1 El mercado '
                                                                                            'del proyecto',
                                                                           'blocks': { '6.3.1.1': { 'block_id': 'block-v1:eol+2030+type@video+block@4e448049b6c64db39ac9c925f2f6ba32',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 8,
                                                                                                                    'interaction_average': 13}}}},
                                                                '6.3.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@8844af31338748e683b19f9ab1317c5e',
                                                                           'vertical_name': '19.2. El '
                                                                                            'estudio del '
                                                                                            'mercado del '
                                                                                            'proyecto',
                                                                           'blocks': { '6.3.3.1': { 'block_id': 'block-v1:eol+2030+type@video+block@15102889a9e44376a11e0ecc5e1633a6',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 7}}}}}},
                                        '6.4': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@56cb905cf7484fcf9a455af018750021',
                                                 'sequential_name': 'Sem 20. Estimación de beneficios',
                                                 'verticals': { '6.4.10': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@374da9034808466da101759aa0744177',
                                                                            'vertical_name': '20.5 '
                                                                                             'Proyección de '
                                                                                             'los beneficios',
                                                                            'blocks': { '6.4.10.1': { 'block_id': 'block-v1:eol+2030+type@video+block@a0506c8611db46b0aeb6483c25a42a5c',
                                                                                                      'block_name': 'Video',
                                                                                                      'chart_data': { 'view_percentage': 0,
                                                                                                                      'interaction_average': 0}}}},
                                                                '6.4.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@8c8c367134544009802ecb72be8983fa',
                                                                           'vertical_name': '20.1 Beneficios '
                                                                                            'del proyecto',
                                                                           'blocks': { '6.4.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@aa67d8d9d2284dc6a5723216d0eb407d',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 7,
                                                                                                                    'interaction_average': 8}}}},
                                                                '6.4.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@51bd420be3fa4d3aae1b090b00622318',
                                                                           'vertical_name': '20.2 Clientes '
                                                                                            'del proyecto',
                                                                           'blocks': { '6.4.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@1ffc781282f34f62bc6f63c16e97932f',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 2}}}},
                                                                '6.4.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@0601e5c1ab924d92bf2ed95ada1ecbd0',
                                                                           'vertical_name': '20.3 Evaluación '
                                                                                            'incremental',
                                                                           'blocks': { '6.4.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@e55f55517aef4a6e97f99762eeee6846',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 4}}}},
                                                                '6.4.8': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@2502bb3525e14b5fa7e213cff81dd962',
                                                                           'vertical_name': '20.4 Valoración '
                                                                                            'del beneficio',
                                                                           'blocks': { '6.4.8.1': { 'block_id': 'block-v1:eol+2030+type@video+block@bf5f519b7c6d49938957eca2f19cba22',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '6.5': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@f6ca3d9f59414c96ba25644bc2331b0b',
                                                 'sequential_name': 'Sem 21. Estudio jurídico',
                                                 'verticals': { '6.5.1': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@2ab8fc8f6d5341cf848e41267378fbe7',
                                                                           'vertical_name': 'Video',
                                                                           'blocks': { '6.5.1.1': { 'block_id': 'block-v1:eol+2030+type@video+block@adeec4b938d2461cb76d46a5833de33c',
                                                                                                    'block_name': 'Veamos '
                                                                                                                  'de '
                                                                                                                  'que '
                                                                                                                  'se '
                                                                                                                  'trata',
                                                                                                    'chart_data': { 'view_percentage': 3,
                                                                                                                    'interaction_average': 8}}}}}},
                                        '6.6': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@4899ef5373e1489a8eeb0a15822015f6',
                                                 'sequential_name': 'Sem 22. Estudio organizacional',
                                                 'verticals': { '6.6.1': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@956c4040c36d4c368ed7c10d025a1bc7',
                                                                           'vertical_name': 'Video',
                                                                           'blocks': { '6.6.1.1': { 'block_id': 'block-v1:eol+2030+type@video+block@c933c2a4809345b6b84a32ebb14b4b02',
                                                                                                    'block_name': 'Estudio '
                                                                                                                  'organizacional',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '6.7': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@a64ef999b0e9447b9669263071d1df83',
                                                 'sequential_name': 'Sem 23. Estudio técnico',
                                                 'verticals': { '6.7.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@965c684aae8c43ba8d885dd02be65685',
                                                                           'vertical_name': 'El estudio '
                                                                                            'técnico',
                                                                           'blocks': { '6.7.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@efdd6234f7954fdca94d5288a17ccfff',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 3,
                                                                                                                    'interaction_average': 8}}}},
                                                                '6.7.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@46c084225abe4cb99d8379c8485461bb',
                                                                           'vertical_name': 'El punto de '
                                                                                            'partida',
                                                                           'blocks': { '6.7.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@688d66bb4fe5465592b8e0393410758b',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '6.7.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@6a34efedf6394e96b7005c89150f9496',
                                                                           'vertical_name': 'El proceso de '
                                                                                            'producción',
                                                                           'blocks': { '6.7.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@8884b7610e4d4e198f52de27d0393c6f',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 2}}}},
                                                                '6.7.8': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@5416d541a7914b149c8a7e101638d8a3',
                                                                           'vertical_name': 'El tamaño del '
                                                                                            'proyecto',
                                                                           'blocks': { '6.7.8.2': { 'block_id': 'block-v1:eol+2030+type@video+block@ff1934ab000b4008812e10ccc1e21d53',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '6.8': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@36bc5b5d7f7b42b1839b0776c6776f63',
                                                 'sequential_name': 'Sem 23. Sesión práctica',
                                                 'verticals': { '6.8.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@7127b00aa86c476e93a6ee2c776f5ce9',
                                                                           'vertical_name': 'PGA 21: '
                                                                                            'Retroalimentación',
                                                                           'blocks': { '6.8.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@f8648e934b634f7885608e34e1607d4f',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 4,
                                                                                                                    'interaction_average': 14}}}},
                                                                '6.8.3': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@89cbc522b30644d5ba5b72e8416d090d',
                                                                           'vertical_name': 'PGA 22: '
                                                                                            'Retroalimentación',
                                                                           'blocks': { '6.8.3.1': { 'block_id': 'block-v1:eol+2030+type@video+block@7cfe25f20cdc4ff4813f6070f5fab58b',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 16,
                                                                                                                    'interaction_average': 22}}}},
                                                                '6.8.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@71445d4646a64cac829467d0458a4be8',
                                                                           'vertical_name': 'PGA 23: '
                                                                                            'Presentación',
                                                                           'blocks': { '6.8.4.1': { 'block_id': 'block-v1:eol+2030+type@video+block@6019ba27c2fe4f3d986f8e3ea8e148c6',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}}}},
                                        '6.9': { 'sequential_id': 'block-v1:eol+2030+type@sequential+block@fe1add4fe7224e7c80cc09ff1d0d3da6',
                                                 'sequential_name': 'Sem 24. Análisis  de beneficio costo '
                                                                    '(1° parte)',
                                                 'verticals': { '6.9.2': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@b9dab40e743b4ea79485e43cd90300ba',
                                                                           'vertical_name': 'Video: Bases '
                                                                                            'del análisis de '
                                                                                            'beneficio costo',
                                                                           'blocks': { '6.9.2.1': { 'block_id': 'block-v1:eol+2030+type@video+block@829f620314ed4ae0bd842d9bacc715b6',
                                                                                                    'block_name': 'Bases '
                                                                                                                  'del '
                                                                                                                  'ABC',
                                                                                                    'chart_data': { 'view_percentage': 0,
                                                                                                                    'interaction_average': 0}}}},
                                                                '6.9.4': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@ed1b85e126174b6b970d3070501f7965',
                                                                           'vertical_name': 'Video: '
                                                                                            'Inversiones del '
                                                                                            'proyecto',
                                                                           'blocks': { '6.9.4.2': { 'block_id': 'block-v1:eol+2030+type@video+block@e1f1c1d1b24b4426a5080b15583cdc61',
                                                                                                    'block_name': 'Las '
                                                                                                                  'inversiones '
                                                                                                                  'proyectadas',
                                                                                                    'chart_data': { 'view_percentage': 1,
                                                                                                                    'interaction_average': 1}}}},
                                                                '6.9.6': { 'vertical_id': 'block-v1:eol+2030+type@vertical+block@38484371cdc148df9080f740227b750c',
                                                                           'vertical_name': 'Video: utilidad '
                                                                                            'antes de '
                                                                                            'impuestos',
                                                                           'blocks': { '6.9.6.1': { 'block_id': 'block-v1:eol+2030+type@video+block@9eb7243bc9e94e52b1bd5a5997c5ab76',
                                                                                                    'block_name': 'Video',
                                                                                                    'chart_data': { 'view_percentage': 24,
                                                                                                                    'interaction_average': 26}}}}}}}}}}


def get_api_video_interaction(course_id):
    """Returns the video interaction data of a course ({} if the API fails)."""
    if USE_EXAMPLE_VIDEO_INTERACTION_DATA:
        # A copy, so nobody can modify the example data by accident.
        return copy.deepcopy(VIDEO_INTERACTION_EXAMPLE_DATA)

    url = "{}/metrics/video/interaction/{}/".format(get_base_url(), quote(six.text_type(course_id), safe=""))
    try:
        response = requests.get(url, headers=get_api_headers(), timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        logger.exception("ERROR API (video interaction): %s", str(e))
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
