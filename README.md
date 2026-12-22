# EOL Analytics Dashboard

![Coverage Status](/coverage-badge.svg)

![https://github.com/eol-uchile/eol-analytics-dashboard/actions](https://github.com/eol-uchile/eol-analytics-dashboard/workflows/Python%20application/badge.svg)


An Open edX plugin that adds an "Analytics" tab to each course, where staff can see how students are engaging with the course.

## Charts in each tab

### 1. General monitoring
- **Cumulative completion:** a line chart of how much of the course students have completed, week by week.
- **Cumulative time:** a line chart of the total time students have spent in the course. The vertical axis shows hours as HH:mm.

### 2. Activity per week
- **Weekly dedication:** a box plot for each week. Each box shows the typical range of time students spent that week: the middle value, the spread, and the outliers. The time axis is HH:mm.
- **Weekly participation:** bars and a line for each week. The left axis shows time as HH:mm. It shows how engaged students were that week.

### 3. Activity per section
- **Dedication per section:** a box plot of the time students spent in each section of the course.
- **Dedication per subsection:** the same box plot, one box per subsection, grouped by section.
- **Grades per subsection:** one bar per graded subsection with the average grade of the students who answered it. A line shows the response rate, the share of the course's students who answered it. The subsection name sits under the bar and links to that block in the course. The tooltip shows both values and the section it belongs to.
- **Section filter:** a dropdown at the top. It limits all three charts to one section.

### 4. Videos
- **Video viewing:** a grouped box plot with the viewing time per video, grouped by section and subsection.
- **Video interaction:** grouped bars and lines with how students interact with each video. Names sit under the bars, and each video links to its place in the course.

## Where the data comes from
- **Analytics API:** most charts come from a separate analytics API. The plugin calls it from the server, so the API key never reaches the browser.
- **Grades:** these come either from a JSON file uploaded in the Django admin or from Open edX's own grades (`PersistentSubsectionGrade`). A setting chooses which one is used.
## Settings

These values are defined in `plugin_settings` with the defaults below and can be overridden in the LMS settings (for example in `lms.yml` or the environment settings of your deployment).

### `EOL_ANALYTICS_DASHBOARD_API_URL`

The base URL of the analytics API that provides the data of most charts. It is only used from the server.

**Default value:** `''`

```python
EOL_ANALYTICS_DASHBOARD_API_URL = ''
```

### `EOL_ANALYTICS_DASHBOARD_API_TOKEN`

The token used to authenticate against the analytics API. It is sent only from the server and is never exposed to the browser. Do not commit it to the repository.

**Default value:** `''`

```python
EOL_ANALYTICS_DASHBOARD_API_TOKEN = ''
```

### `EOL_ANALYTICS_DASHBOARD_USE_EVALUATIONS_FILES`

Defines where the data of the **Grades per subsection** chart comes from.

- `True`: the data is read from the JSON file uploaded in the Django admin (key `evaluaciones`).
- `False`: the data is built from the native grades of Open edX (`PersistentSubsectionGrade`).

**Default value:** `True`

```python
EOL_ANALYTICS_DASHBOARD_USE_EVALUATIONS_FILES = True
```

## Site configuration
 These values can be overridden on a per-site basis through **Site Configuration** using **SiteHelpers**, allowing site-specific customization without modifying the platform's global settings.

URL to redirect a differnt LMS
- */admin/site_configuration/siteconfiguration/*
- **"EOL_ANALYTICS_DASHBOARD_LMS_URL_JUMP": local-eol.uchile.cl**


## Settings

These values are defined in `plugin_settings` with the defaults below and can be overridden in the LMS settings (for example in `lms.yml` or the environment settings of your deployment).

### `EOL_ANALYTICS_DASHBOARD_API_URL`

The base URL of the analytics API that provides the data of most charts. It is only used from the server.

**Default value:** `''`

```python
EOL_ANALYTICS_DASHBOARD_API_URL = ''
```

### `EOL_ANALYTICS_DASHBOARD_API_TOKEN`

The token used to authenticate against the analytics API. It is sent only from the server and is never exposed to the browser. Do not commit it to the repository.

**Default value:** `''`

```python
EOL_ANALYTICS_DASHBOARD_API_TOKEN = ''
```

### `EOL_ANALYTICS_DASHBOARD_USE_EVALUATIONS_FILES`

Defines where the data of the **Grades per subsection** chart comes from.

- `True`: the data is read from the JSON file uploaded in the Django admin (key `evaluaciones`).
- `False`: the data is built from the native grades of Open edX (`PersistentSubsectionGrade`).

**Default value:** `True`

```python
EOL_ANALYTICS_DASHBOARD_USE_EVALUATIONS_FILES = True
```

## TESTS
**Prepare tests:**

- Install **act** following the instructions in [https://nektosact.com/installation/index.html](https://nektosact.com/installation/index.html)

- Obtain pull_request.json file from DevOps teams

**Run tests:**
- In a terminal at the root of the project
    ```
    act -W .github/workflows/pythonapp.yml --bind --eventpath pull_request.json --pull=false
    ```
