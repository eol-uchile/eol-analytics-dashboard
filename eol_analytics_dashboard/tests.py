# -*- coding: utf-8 -*-
"""
Unit tests of the analytics dashboard view (EolAnalyticsDashboardFragmentView).

Run with the LMS or the CMS settings (the tests use their own urlconf):
    python manage.py lms --settings=test test eol_analytics_dashboard.tests

The calls to the analytics API are always mocked: the tests never use the network.
"""
# Installed packages (via pip)
from django.contrib.auth.models import User
from django.test import RequestFactory
from django.conf.urls import include, url
from django.http import Http404
from django.template.loader import render_to_string
from django.test import TestCase, override_settings
from django.urls import reverse
from mock import MagicMock, Mock, patch
from types import SimpleNamespace
from uuid import uuid4

# Edx dependencies
from common.djangoapps.course_modes.tests.factories import CourseModeFactory
from common.djangoapps.student.roles import CourseStaffRole
from common.djangoapps.student.tests.factories import CourseEnrollmentFactory, UserFactory
from openedx.core.djangoapps.site_configuration.tests.test_util import with_site_configuration_context
from opaque_keys.edx.keys import CourseKey
from xmodule.modulestore.tests.django_utils import ModuleStoreTestCase
from xmodule.modulestore.tests.factories import CourseFactory

# Internal project dependencies
from .models import DataFile
from .plugins import EolDashboardAnalyticsTab
from . import data_files, fetch_metrics, utils, views


# Everything that get_context() sends to the templates as chart data: the API function that fills it
# (patched in views.py) -> (context keys that receive its result, data it returns in the tests).
# The two video charts use the same data (get_api_video_visualization).
API_DATA = {
    'get_api_cumulative_completion': (['cumulative_completion_data'], {'weeks': ['completion']}),
    'get_api_cumulative_time': (['cumulative_time_data'], {'weeks': ['time']}),
    'get_api_weekly_dedication': (['weekly_dedication_data'], {'weeks': ['dedication']}),
    'get_api_weekly_engagement': (['weekly_engagement_data'], {'weeks': ['engagement']}),
    'get_api_section_dedication': (['section_dedication_data'], {'chapters': ['section']}),
    'get_api_sequential_dedication': (['sequential_dedication_data'], {'chapters': ['sequential']}),
    'get_grades_data': (['subsection_grades_data'], {'chapters': ['grades']}),
    'get_api_video_visualization': (['video_visualization_data', 'video_interaction_data'], {'chapters': ['videos']}),
}

CHART_IDS = [
    'completitud-acumulada', 'tiempo-acumulado',
    'dedicacion-semanal', 'participacion-semanal',
    'dedicacion-seccion', 'dedicacion-subseccion', 'calificaciones-subseccion',
    'visualizacion-videos', 'interaccion-videos',
]

PAGE_TEMPLATE = 'eol_analytics_dashboard/analytics_dashboard_fragment.html'

FRAGMENTS = [
    'general_monitoring_fragment', 'activity_per_week_fragment',
    'activity_per_module_fragment', 'videos_fragment',
]


# The plugin registers its urls only in the LMS. This module is the urlconf of the tests, so they also
# run with the CMS settings.
urlpatterns = [
    url(r'', include('eol_analytics_dashboard.urls')),
]


@override_settings(ROOT_URLCONF=__name__)
class TestEolAnalyticsDashboardView(ModuleStoreTestCase):
    def setUp(self):
        super(TestEolAnalyticsDashboardView, self).setUp()
        # Unique run per test: the modulestore can keep the courses of other tests (DuplicateCourseError).
        self.course = CourseFactory.create(org='mss', course='999', run=uuid4().hex[:8], display_name='2020')
        self.course_key = self.course.id

        self.staff = UserFactory(username='staff', password='test')
        CourseStaffRole(self.course_key).add_users(self.staff)
        CourseEnrollmentFactory(user=self.staff, course_id=self.course_key)

        self.student = UserFactory(username='student', password='test')
        CourseEnrollmentFactory(user=self.student, course_id=self.course_key)

        self.url = reverse('analytics_dashboard_view', kwargs={'course_id': str(self.course_key)})

        # Every API call is mocked; self.api[name] is the mock of get_api_<name>.
        self.api = {}
        for name, (_context_keys, data) in API_DATA.items():
            patcher = patch.object(views, name, return_value=data)
            self.api[name] = patcher.start()
            self.addCleanup(patcher.stop)

        # The page template extends the LMS main.html (header, footer...), which needs urls and context that
        # do not belong to this plugin. The page is replaced by a stub; the tabs and charts are rendered for real.
        def render_template(template_name, *args, **kwargs):
            if template_name == PAGE_TEMPLATE:
                return '<div id="analytics-dashboard-page"></div>'
            return render_to_string(template_name, *args, **kwargs)

        render = patch.object(views, 'render_to_string', side_effect=render_template)
        self.render = render.start()
        self.addCleanup(render.stop)

        availability = patch.object(views, 'check_api_availability', return_value=True)
        self.availability = availability.start()
        self.addCleanup(availability.stop)

    def _login(self, user):
        self.client.login(username=user.username, password='test')

    def _context(self, user=None):
        """Calls get_context() directly, without going through the page."""
        request = RequestFactory().get(self.url)
        request.user = user or self.staff
        view = views.EolAnalyticsDashboardFragmentView()
        return view.get_context(request, str(self.course_key), self.course, self.course_key)

    def test_staff_can_render_page(self):
        """
            Test render page as course staff
            1. Login as staff
            2. GET the dashboard: status 200
            3. The page template received the four rendered tabs
        """
        self._login(self.staff)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        page_context = [call[0][1] for call in self.render.call_args_list if call[0][0] == PAGE_TEMPLATE][0]
        for fragment in FRAGMENTS:
            self.assertTrue(page_context[fragment], fragment)

    def test_context_has_the_data_of_every_chart(self):
        """
            Test data of every chart in the context
            1. Call get_context with every API function patched
            2. Each context key has what its API function returned
            3. Each API function was called once
        """
        context = self._context()
        for name, (context_keys, data) in API_DATA.items():
            for context_key in context_keys:
                self.assertEqual(context[context_key], data, context_key)
            self.api[name].assert_called_once()

    def test_context_has_the_chart_bodies(self):
        """
            Test chart bodies in the context
            1. Call get_context
            2. There is a chart body for every chart id used by the templates
        """
        context = self._context()
        self.assertEqual(sorted(context['chart_bodies']), sorted(CHART_IDS))
        for chart_id in CHART_IDS:
            self.assertIn('{}-chart-wrapper'.format(chart_id), context['chart_bodies'][chart_id])

    def test_context_has_the_tab_fragments(self):
        """
            Test tab fragments in the context
            1. Call get_context
            2. The four tabs are rendered and carry their own JSON config
        """
        context = self._context()
        for fragment in FRAGMENTS:
            self.assertTrue(context[fragment], fragment)
        self.assertIn('general_monitoring_config', context['general_monitoring_fragment'])
        self.assertIn('activity_per_module_config', context['activity_per_module_fragment'])
        self.assertIn('videos_config', context['videos_fragment'])

    def test_context_page_url_and_course(self):
        """
            Test course and page_url in the context
            1. Call get_context
            2. course is the course and page_url is the dashboard url
        """
        context = self._context()
        self.assertEqual(context['course'], self.course)
        self.assertEqual(context['page_url'], self.url)

    def test_lms_base_from_site_configuration(self):
        """
            Test lms_base with site configuration
            1. Set EOL_ANALYTICS_DASHBOARD_LMS_URL_JUMP in the site configuration
            2. lms_base is that value
        """
        with with_site_configuration_context(configuration={'EOL_ANALYTICS_DASHBOARD_LMS_URL_JUMP': 'https://jump.test'}):
            context = self._context()
        self.assertEqual(context['lms_base'], 'https://jump.test')

    def test_lms_base_default(self):
        """
            Test lms_base without site configuration
            1. Patch get_lms_base_url
            2. lms_base is the LMS url
        """
        with patch.object(views, 'get_lms_base_url', return_value='https://lms.test'):
            context = self._context()
        self.assertEqual(context['lms_base'], 'https://lms.test')

    def test_context_has_the_course_id_for_the_links(self):
        """
            Test course_id in the context
            1. Call get_context
            2. course_id is sent (the video and subsection links need it)
        """
        context = self._context()
        self.assertIn('course_id', context)
        self.assertTrue(context['course_id'])

    def test_page_renders_when_api_is_not_available(self):
        """
            Test render page when the API is not available
            1. Patch check_api_availability to False
            2. GET the dashboard: status 200 (the charts show "data not available")
            3. The analytics API was never called
        """
        self.availability.return_value = False
        self._login(self.staff)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        for mock_function in self.api.values():
            mock_function.assert_not_called()

    def test_context_data_is_none_when_api_is_not_available(self):
        """
            Test context data when the API is not available
            1. Patch check_api_availability to False
            2. Call get_context: the data of every chart is None
        """
        self.availability.return_value = False
        context = self._context()
        for context_keys, _data in API_DATA.values():
            for context_key in context_keys:
                self.assertIsNone(context[context_key], context_key)
                
    def _render_to_fragment(self, user):
        """Calls render_to_fragment() directly, without going through the url."""
        request = RequestFactory().get(self.url)
        request.user = user
        return views.EolAnalyticsDashboardFragmentView().render_to_fragment(request, course_id=str(self.course_key))
    
    def test_render_to_fragment_without_access(self):
        """
            Test access without staff access nor data researcher permission
            1. Enrolled student, the course is loaded (get_course_with_access patched), has_access False and has_perm False
            2. Http404 is raised
            3. The analytics API was never called
        """
        with patch.object(views, 'get_course_with_access', return_value=self.course), \
                patch.object(views, 'has_access', return_value=False), \
                patch.object(User, 'has_perm', return_value=False), \
                self.assertRaises(Http404):
            self._render_to_fragment(self.student)
        for mock_function in self.api.values():
            mock_function.assert_not_called()

class TestDataFileModel(TestCase):
    def setUp(self):
        super(TestDataFileModel, self).setUp()
        # Not saved: the file is only a name, so nothing is written to the storage (S3).
        self.data_file = DataFile(
            key=DataFile.EVALUACIONES,
            file='eol_analitycs_dashboard/data_files/example_module.json',
        )

    def test_DataFile_str_function(self):
        """
            Tests that the __str__ method returns the expected format:
            '<key>: <file name>'.
        """
        self.assertEqual(
            self.data_file.__str__(),
            'evaluaciones: eol_analitycs_dashboard/data_files/example_module.json'
        )

class TestEolDashboardAnalyticsTab(ModuleStoreTestCase):
    def setUp(self):
        super(TestEolDashboardAnalyticsTab, self).setUp()
        self.course = CourseFactory.create(org='mss', course='999', run=uuid4().hex[:8])
        self.staff = UserFactory(username='staff', password='test')
        CourseStaffRole(self.course.id).add_users(self.staff)
        CourseEnrollmentFactory(user=self.staff, course_id=self.course.id)
        self.student = UserFactory(username='student', password='test')
        CourseEnrollmentFactory(user=self.student, course_id=self.course.id)

    def test_is_enabled(self):
        """
            Test is_enabled
        """
        self.assertTrue(EolDashboardAnalyticsTab.is_enabled(self.course, self.staff))

class FakeLocation(str):
    """Usage key of a fake block: it only needs to be a string that can be mapped into the course."""
 
    def map_into_course(self, course_key):
        return self
 
def fake_block(block_id, children=None, graded=False):
    """A chapter or subsection of the course structure, with the attributes that the metric reads."""
    return SimpleNamespace(
        location=FakeLocation(block_id),
        display_name='name of {}'.format(block_id),
        graded=graded,
        get_children=lambda: children or [],
    )

@override_settings(
    EOL_ANALYTICS_DASHBOARD_API_URL='https://api.test',
    EOL_ANALYTICS_DASHBOARD_API_TOKEN='token_test',
)
class TestFetchMetrics(TestCase):
    def setUp(self):
        super(TestFetchMetrics, self).setUp()
        self.course_id = 'course-v1:mss+999+2020'

    @patch("requests.get")
    def test_check_api_availability(self, get):
        """
            Test check_api_availability
            1. Success: returns True and asks the base url of the API with a timeout
            2. Error from the API (raise_for_status): returns False
            3. Connection error: returns False
        """
        response = Mock(status_code=200)
        response.json.return_value = {'status': 'ok'}
        get.return_value = response
        self.assertTrue(fetch_metrics.check_api_availability())
        self.assertEqual(get.call_args[0][0], 'https://api.test/')
        self.assertTrue(get.call_args[1]['timeout'])
 
        response.raise_for_status.side_effect = Exception('500 Server Error')
        self.assertFalse(fetch_metrics.check_api_availability())
 
        get.side_effect = Exception('Connection refused')
        self.assertFalse(fetch_metrics.check_api_availability())

    @patch("requests.get")
    def test_get_api_cumulative_completion(self, get):
        """
            Test get_api_cumulative_completion
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_cumulative_completion(self.course_id)
        self.assertEqual(result, data)
    
        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/overview/completion/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])
    
        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_cumulative_completion(self.course_id)
        self.assertEqual(result, {})
    
        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_cumulative_completion(self.course_id)
        self.assertEqual(result, {})

    @patch("requests.get")
    def test_get_api_cumulative_time(self, get):
        """
            Test get_api_cumulative_time
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_cumulative_time(self.course_id)
        self.assertEqual(result, data)

        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/overview/time/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])

        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_cumulative_time(self.course_id)
        self.assertEqual(result, {})

        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_cumulative_time(self.course_id)
        self.assertEqual(result, {})

    @patch("requests.get")
    def test_get_api_weekly_dedication(self, get):
        """
            Test get_api_weekly_dedication
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_weekly_dedication(self.course_id)
        self.assertEqual(result, data)

        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/weekly/dedication/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])

        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_weekly_dedication(self.course_id)
        self.assertEqual(result, {})

        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_weekly_dedication(self.course_id)
        self.assertEqual(result, {})

    @patch("requests.get")
    def test_get_api_weekly_engagement(self, get):
        """
            Test get_api_weekly_engagement
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_weekly_engagement(self.course_id)
        self.assertEqual(result, data)

        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/weekly/engagement/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])

        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_weekly_engagement(self.course_id)
        self.assertEqual(result, {})

        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_weekly_engagement(self.course_id)
        self.assertEqual(result, {})
    
    @patch("requests.get")
    def test_get_api_section_dedication(self, get):
        """
            Test get_api_section_dedication
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_section_dedication(self.course_id)
        self.assertEqual(result, data)

        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/structure/dedication/chapter/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])

        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_section_dedication(self.course_id)
        self.assertEqual(result, {})

        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_section_dedication(self.course_id)
        self.assertEqual(result, {})

    @patch("requests.get")
    def test_get_api_sequential_dedication(self, get):
        """
            Test get_api_sequential_dedication
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_sequential_dedication(self.course_id)
        self.assertEqual(result, data)

        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/structure/dedication/sequential/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])

        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_sequential_dedication(self.course_id)
        self.assertEqual(result, {})

        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_sequential_dedication(self.course_id)
        self.assertEqual(result, {})

    @patch("eol_analytics_dashboard.utils.load_data_file")
    def test_get_grades_data(self, load_data_file):
        """
            Test get_grades_data
            1. Without mock evaluations: uses the native grades and does not read the uploaded file
            2. Mock evaluations, but no valid JSON uploaded: returns an empty dict
            3. Mock evaluations, but the course is not in the JSON: returns an empty dict
            4. Mock evaluations, the course has no structure: returns an empty dict
            5. Mock evaluations and the course is in the JSON: returns its structure ({"chapters": ...})
            6. The course id can be a text or a CourseKey
        """
        structure = {
            'chapters': {
                '1': {
                    'chapter_id': 'block-v1:eol+2030+type@chapter+block@9cd7977d',
                    'chapter_name': 'A. Bienvenida e inducción',
                    'sequentials': {},
                },
            },
        }
        course_key = CourseKey.from_string(self.course_id)
        all_mock_data = {'course_id': {self.course_id: {'structure': structure}, 'course-v1:mss+888+2020': {}}}

        with patch("eol_analytics_dashboard.fetch_metrics.get_native_grades_data", return_value=structure) as native:
            self.assertEqual(fetch_metrics.get_grades_data(self.course_id), structure)
        native.assert_called_once_with(self.course_id)
        load_data_file.assert_not_called()

        load_data_file.return_value = None
        self.assertEqual(fetch_metrics.get_grades_data(self.course_id, True), {})
        self.assertEqual(load_data_file.call_args[0][0], DataFile.EVALUACIONES)

        load_data_file.return_value = all_mock_data
        self.assertEqual(fetch_metrics.get_grades_data('course-v1:mss+777+2020', True), {})

        self.assertEqual(fetch_metrics.get_grades_data('course-v1:mss+888+2020', True), {})

        self.assertEqual(fetch_metrics.get_grades_data(self.course_id, True), structure)

        self.assertEqual(fetch_metrics.get_grades_data(course_key, True), structure)
    
    def _patch_native_grades(self, students, rows, chapters):
        """
        Patch what the native grades read: the students, the grades of the subsections and the course structure.
        Returns the mock of PersistentSubsectionGrade, to check how it was queried.
        """
        get_students = patch("eol_analytics_dashboard.utils.get_course_students").start()
        get_students.return_value.values_list.return_value = students
        grade_model = patch("eol_analytics_dashboard.utils.PersistentSubsectionGrade").start()
        query = grade_model.objects.filter.return_value.annotate.return_value.values.return_value
        query.annotate.return_value = rows
        store = patch("eol_analytics_dashboard.utils.modulestore").start()
        store.return_value.get_course.return_value = SimpleNamespace(get_children=lambda: chapters)
        self.addCleanup(patch.stopall)
        return grade_model
 
    def test_get_grades_data_native(self):
        """
            Test get_grades_data with the native grades
            1. Only the graded subsections are included, numbered by chapter and subsection
            2. grade_average is the average of the students that answered
            3. response_rate is the students that answered over the students of the course
            4. A graded subsection that nobody answered has 0 and 0
            5. A chapter without graded subsections is left out (the next chapter takes its number)
        """
        chapters = [
            fake_block('chapter-1', [fake_block('seq-1', graded=True), fake_block('seq-2', graded=False)]),
            fake_block('chapter-2', [fake_block('seq-3', graded=False)]),
            fake_block('chapter-3', [fake_block('seq-4', graded=True)]),
        ]
        rows = [{'usage_key': 'seq-1', 'average': 66.666, 'answered': 3}]
        grade_model = self._patch_native_grades([1, 2, 3, 4], rows, chapters)

        result = fetch_metrics.get_grades_data(self.course_id)

        self.assertEqual(sorted(result['chapters']), ['1', '2'])
        self.assertEqual(result['chapters']['1']['chapter_id'], 'chapter-1')
        self.assertEqual(result['chapters']['2']['chapter_name'], 'name of chapter-3')
        self.assertEqual(list(result['chapters']['1']['sequentials']), ['1.1'])

        sequential = result['chapters']['1']['sequentials']['1.1']
        self.assertEqual(sequential['sequential_id'], 'seq-1')
        self.assertEqual(sequential['sequential_name'], 'name of seq-1')
        self.assertEqual(sequential['chart_data'], {'grade_average': 66.7, 'response_rate': 75.0})
        self.assertNotIn('verticals', sequential)

        no_answers = result['chapters']['2']['sequentials']['2.1']
        self.assertEqual(no_answers['chart_data'], {'grade_average': 0, 'response_rate': 0.0})

        filters = grade_model.objects.filter.call_args[1]
        self.assertEqual(filters['user_id__in'], [1, 2, 3, 4])
        self.assertEqual(filters['first_attempted__isnull'], False)
        self.assertEqual(filters['possible_graded__gt'], 0)

    def test_get_grades_data_native_without_students(self):
        """
            Test get_grades_data with the native grades and a course without students
            1. The grades are not even queried
            2. The graded subsections are listed with 0 and 0 (no division by zero)
        """
        chapters = [fake_block('chapter-1', [fake_block('seq-1', graded=True)])]
        grade_model = self._patch_native_grades([], [], chapters)

        result = fetch_metrics.get_grades_data(self.course_id)

        grade_model.objects.filter.assert_not_called()
        sequential = result['chapters']['1']['sequentials']['1.1']
        self.assertEqual(sequential['chart_data'], {'grade_average': 0, 'response_rate': 0})
 
    def test_get_grades_data_native_without_graded_subsections(self):
        """
            Test get_grades_data with the native grades and a course without graded subsections
            1. Returns the structure with no chapters (the chart shows no data)
        """
        chapters = [fake_block('chapter-1', [fake_block('seq-1', graded=False)])]
        self._patch_native_grades([1], [], chapters)
        self.assertEqual(fetch_metrics.get_grades_data(self.course_id), {'chapters': {}})
 
    def test_get_grades_data_native_errors(self):
        """
            Test get_grades_data with the native grades when something fails
            1. The course does not exist in the modulestore: returns an empty dict
            2. Any error while reading the grades: returns an empty dict
        """
        self._patch_native_grades([1], [], [])
        store = utils.modulestore
        store.return_value.get_course.return_value = None
        self.assertEqual(fetch_metrics.get_grades_data(self.course_id), {})

        store.return_value.get_course.side_effect = Exception('modulestore error')
        self.assertEqual(fetch_metrics.get_grades_data(self.course_id), {})

    @patch("requests.get")
    def test_get_api_video_visualization(self, get):
        """
            Test get_api_sequential_dedication
            1. Success: returns the json of the API
            2. The url is built with the course id quoted and the request uses the headers and a timeout
            3. Error from the API (raise_for_status): returns an empty dict
            4. Connection error: returns an empty dict
        """
        data = {'chapters': ['sequential']}
        response = Mock(status_code=200)
        response.json.return_value = data
        get.return_value = response
        result = fetch_metrics.get_api_video_visualization(self.course_id)
        self.assertEqual(result, data)

        url = get.call_args[0][0]

        self.assertTrue(url.startswith('https://api.test/metrics/video/visualization/'))
        self.assertIn('course-v1%3Amss%2B999%2B2020', url)
        self.assertIn('token_test', str(get.call_args[1]['headers']))
        self.assertTrue(get.call_args[1]['timeout'])

        response.raise_for_status.side_effect = Exception('500 Server Error')
        result = fetch_metrics.get_api_video_visualization(self.course_id)
        self.assertEqual(result, {})

        get.side_effect = Exception('Connection refused')
        result = fetch_metrics.get_api_video_visualization(self.course_id)
        self.assertEqual(result, {})

class TestLoadDataFile(TestCase):
    def setUp(self):
        super(TestLoadDataFile, self).setUp()
        # The cache lives in the module: every test starts with it empty.
        data_files._CACHE.clear()
        self.addCleanup(data_files._CACHE.clear)
 
        # DataFile is replaced, so nothing is read from the database or from the storage (S3).
        model = patch("eol_analytics_dashboard.models.DataFile").start()
        self.addCleanup(patch.stopall)
        self.query = model.objects.filter.return_value.order_by.return_value
        self.query.first.return_value = self._data_file(pk=1, content=b'\xef\xbb\xbf{"chapters": {}}')
 
    def _data_file(self, pk, content, name='data_files/example.json'):
        """A DataFile with the given content (bytes) in its file."""
        data_file = MagicMock(pk=pk)
        data_file.file.name = name
        data_file.file.open.return_value.__enter__.return_value.read.return_value = content
        return data_file
 
    def test_load_data_file(self):
        """
            Test load_data_file
            1. Reads the most recent file of the key and gives its text to parse (without the BOM)
            2. Returns what parse returned
        """
        parse = Mock(return_value={'chapters': {}})
        result = data_files.load_data_file('evaluaciones', parse)
        self.assertEqual(result, {'chapters': {}})
        parse.assert_called_once_with('{"chapters": {}}')
 
    def test_load_data_file_without_files(self):
        """
            Test load_data_file when there is no file for the key
            1. Returns None and parse is never called
        """
        self.query.first.return_value = None
        parse = Mock()
        self.assertIsNone(data_files.load_data_file('evaluaciones', parse))
        parse.assert_not_called()
 
    def test_load_data_file_database_error(self):
        """
            Test load_data_file when the database fails
            1. Returns None
        """
        self.query.first.side_effect = Exception('database error')
        self.assertIsNone(data_files.load_data_file('evaluaciones', Mock()))
 
    def test_load_data_file_cache(self):
        """
            Test load_data_file cache
            1. The second call with the same file returns the same data without reading the file again
            2. A new file for the key (other pk) is read and parsed again
            3. The cache is by key: another key does not use the data of this one
        """
        first = self.query.first.return_value
        parse = Mock(side_effect=['old', 'new', 'other'])
 
        self.assertEqual(data_files.load_data_file('evaluaciones', parse), 'old')
        self.assertEqual(data_files.load_data_file('evaluaciones', parse), 'old')
        self.assertEqual(parse.call_count, 1)
        self.assertEqual(first.file.open.call_count, 1)
 
        self.query.first.return_value = self._data_file(pk=2, content=b'{}')
        self.assertEqual(data_files.load_data_file('evaluaciones', parse), 'new')
        self.assertEqual(parse.call_count, 2)
 
        self.assertEqual(data_files.load_data_file('other_key', parse), 'other')
        self.assertEqual(parse.call_count, 3)
 
    def test_load_data_file_read_error(self):
        """
            Test load_data_file when the file cannot be read or parsed
            1. The file cannot be opened: returns None
            2. parse fails (invalid content): returns None
            3. Nothing is cached after a failure: the next call tries again
        """
        data_file = self.query.first.return_value
        data_file.file.open.side_effect = Exception('storage error')
        self.assertIsNone(data_files.load_data_file('evaluaciones', Mock()))
 
        data_file.file.open.side_effect = None
        self.assertIsNone(data_files.load_data_file('evaluaciones', Mock(side_effect=ValueError('invalid json'))))
        self.assertEqual(data_files._CACHE, {})
 
        self.assertEqual(data_files.load_data_file('evaluaciones', Mock(return_value='ok')), 'ok')

class TestGetCourseStudents(ModuleStoreTestCase):
    def setUp(self):
        super(TestGetCourseStudents, self).setUp()
        self.course = CourseFactory.create(org='mss', course='999', run=uuid4().hex[:8])
        self.course_key = self.course.id
        CourseModeFactory(course_id=self.course_key, mode_slug='audit')

        self.student = UserFactory(username='student', password='test')
        CourseEnrollmentFactory(user=self.student, course_id=self.course_key, mode='audit')

        self.staff = UserFactory(username='staff', password='test')
        CourseEnrollmentFactory(user=self.staff, course_id=self.course_key, mode='audit')
        CourseStaffRole(self.course_key).add_users(self.staff)

    def _user_ids(self, course_key=None):
        """The ids of the students that get_course_students returns."""
        students = utils.get_course_students(course_key or self.course_key)
        return list(students.values_list('user_id', flat=True))

    def test_get_course_students(self):
        """
            Test get_course_students
            1. The enrolled student is included
            2. The staff of the course is left out, even if it is enrolled
        """
        self.assertEqual(self._user_ids(), [self.student.id])

    def test_get_course_students_other_course(self):
        """
            Test get_course_students with the enrollments of another course
            1. A student enrolled only in another course is not included
            2. A course without students returns an empty list
        """
        other_course = CourseFactory.create(org='mss', course='888', run=uuid4().hex[:8])
        other_student = UserFactory(username='other_student', password='test')
        CourseEnrollmentFactory(user=other_student, course_id=other_course.id, mode='audit')

        self.assertNotIn(other_student.id, self._user_ids())
        self.assertEqual(self._user_ids(CourseFactory.create(org='mss', course='777', run=uuid4().hex[:8]).id), [])
