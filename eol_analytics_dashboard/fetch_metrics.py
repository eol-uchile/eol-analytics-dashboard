# Python Standard Libraries
import logging
import requests
import six
from urllib.parse import quote

# Installed packages (via pip)
from django.conf import settings

# Internal project dependencies
from .utils import get_mock_grades_data, get_native_grades_data

logger = logging.getLogger(__name__)

# ==========================================
# Path API
# ==========================================
def get_api_headers():
    api_token = getattr(settings, "EOL_ANALYTICS_DASHBOARD_API_TOKEN", "")
    return {"accept": "application/json", "X-API-KEY": api_token}

def get_base_url():
    return getattr(settings, "EOL_ANALYTICS_DASHBOARD_API_URL", "").rstrip("/")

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

def get_grades_data(course_id, use_mock_evals=False):
    """
    Return the structure of the grades chart ({"chapters": {...}}) of one course.
 
    With use_mock_evals the structure comes from the JSON uploaded in the admin panel; otherwise it is built
    from the native grades of Open edX. It returns an empty dict when there is no data or on any error.
    """
    if use_mock_evals:
        return get_mock_grades_data(course_id)
    try:
        return get_native_grades_data(course_id)
    except Exception as e:
        logger.exception("Error with native grades: %s", str(e))
        return {}
 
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
