/*
 * Tab "Actividad por sección".
 *
 *  - dedicacion_seccion: box plot, drawn by the shared loader EOLDashboard.loadBoxPlotChart.
 *    Its data comes from the view, through the key "sectionDedicationData" of the JSON block
 *    #activity_per_module_config rendered by activity_per_module.html.
 *  - dedicacion_subseccion: box plot by subsection (the label is the sequential name), same loader.
 *    Key "subsectionDedicationData" of the same block.
 *  - calificaciones_subseccion: bars (average grade) + line (response rate) by subsection, drawn by
 *    EOLSubsectionBarLine (js/charts/subsection_bar_line_chart.js) with the loader of this file
 *    (independent of the box plot loader). Key "subsectionGradesData" of the same block.
 *
 * The select "Filtrar por sección" (js/filters/chapter_filter.js) filters the three charts by chapter.
 */
(function (window, document) {
    'use strict';

    var dashboard = window.EOLDashboard;
    if (!dashboard) { return; }

    // Resolved at call time so the translation catalog can be loaded after this file.
    function gettext(msgid) {
        return typeof window.gettext === 'function' ? window.gettext(msgid) : msgid;
    }

    /* ---------- Calificaciones por subsección: own loader (independent of the box plot loader) ---------- */

    var CONFIG_ID = 'activity_per_module_config';
    var scripts = {};

    function loadScript(src) {
        if (!src) { return Promise.reject(new Error('Missing script URL in #' + CONFIG_ID)); }
        if (!scripts[src]) {
            scripts[src] = new Promise(function (resolve, reject) {
                var el = document.createElement('script');
                el.src = src;
                el.async = true;
                el.onload = resolve;
                el.onerror = function () {
                    delete scripts[src];
                    reject(new Error('Could not load ' + src));
                };
                document.head.appendChild(el);
            });
        }
        return scripts[src];
    }

    function ensure(src, isReady) {
        return isReady() ? Promise.resolve() : loadScript(src);
    }

    // Current filter. An empty chapter means all the modules.
    var filters = { chapter: '' };
    var filtersBound = false;

    function applyFilters(data) {
        return window.EOLFilters ? window.EOLFilters.byChapter(data, filters.chapter) : data;
    }

    function readConfig() {
        var node = document.getElementById(CONFIG_ID);
        try {
            return node ? (JSON.parse(node.textContent) || {}) : {};
        } catch (error) {
            return {};
        }
    }

    // Fills the select once and redraws the charts when it changes. A failure here must not
    // stop the charts, they are drawn without filter.
    function setupFilters(panel) {
        var select = panel.querySelector('#filter-module');
        var node = document.getElementById(CONFIG_ID);
        if (!select || filtersBound) { return Promise.resolve(); }

        return ensure(node && node.getAttribute('data-filters-src'), function () { return !!window.EOLFilters; })
            .then(function () {
                var config = readConfig();
                var allLabel = select.getAttribute('data-all-label') || gettext('Todos');
                window.EOLFilters.fillSelect(select, window.EOLFilters.chapterOptions([
                    config.sectionDedicationData,
                    config.subsectionDedicationData,
                    config.subsectionGradesData
                ]), allLabel, filters.chapter);
                select.addEventListener('change', function () {
                    filters.chapter = select.value;
                    drawCharts(panel);
                });
                filtersBound = true;
            })
            .catch(function (error) {
                console.error('[activity_per_module] Could not set up the filter', error);
            });
    }

    function setState(wrapper, state) {
        if (!wrapper) { return; }
        wrapper.setAttribute('data-state', state);
        wrapper.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
    }

    // Resolves true when the chart was drawn.
    function loadCalificacionesSubseccion(panel) {
        var wrapper = panel.querySelector('#calificaciones-subseccion-chart-wrapper');
        var container = panel.querySelector('#calificaciones-subseccion-chart');
        var node = document.getElementById(CONFIG_ID);
        var config = {};

        setState(wrapper, 'loading');

        try {
            config = node ? (JSON.parse(node.textContent) || {}) : {};
        } catch (error) {
            console.error('[activity_per_module] Invalid config block "' + CONFIG_ID + '"', error);
        }

        return Promise.all([
            ensure(node && node.getAttribute('data-d3-src'), function () { return !!window.d3; }),
            ensure(node && node.getAttribute('data-subsection-bar-line-chart-src'),
                function () { return !!window.EOLSubsectionBarLine; })
        ]).then(function () {
            var items = window.EOLSubsectionBarLine.parseChapters(applyFilters(config.subsectionGradesData));
            if (!items.length) {
                setState(wrapper, 'empty');
                return false;
            }
            // Mark it ready before drawing, so the container is visible and has a width.
            setState(wrapper, 'ready');
            window.EOLSubsectionBarLine.render(window.d3, container, items, {
                barLabel: gettext('Promedio de calificación'),
                lineLabel: gettext('Tasa de respuesta'),
                // Each subsection name is a link: <lmsBase>/courses/<courseId>/jump_to/<sequential_id>
                lmsBase: config.lmsBase,
                courseId: config.courseId
            });
            return true;
        }).catch(function (error) {
            console.error('[activity_per_module] Could not show "calificaciones-subseccion"', error);
            setState(wrapper, 'error');
            return false;
        });
    }

    function drawCharts(panel) {
        return Promise.all([
            dashboard.loadBoxPlotChart(panel, {
                configId: CONFIG_ID,
                chartId: 'dedicacion-seccion',
                configKey: 'sectionDedicationData',
                filterData: applyFilters,
                chartOptions: {
                    valueFormat: dashboard.formatHours,   // hours as HH:mm in the tooltip...
                    hoursAxis: dashboard.hoursAxis        // ...and in the y axis
                },
                yLabel: function () { return gettext('Horas de dedicación por sección'); }
            }),
            dashboard.loadBoxPlotChart(panel, {
                configId: CONFIG_ID,
                chartId: 'dedicacion-subseccion',
                configKey: 'subsectionDedicationData',
                filterData: applyFilters,
                // Each subsection name is a link: <lmsBase>/courses/<courseId>/jump_to/<sequential_id>
                chartOptions: function (config) {
                    return {
                        lmsBase: config.lmsBase,
                        courseId: config.courseId,
                        valueFormat: dashboard.formatHours,   // hours as HH:mm in the tooltip...
                        hoursAxis: dashboard.hoursAxis        // ...and in the y axis
                    };
                },
                yLabel: function () { return gettext('Horas de dedicación por subsección'); }
            }),
            loadCalificacionesSubseccion(panel)
        ]).then(function (results) {
            return results.some(Boolean);
        });
    }

    dashboard.registerTab('activity_per_module', {
        // The retry button of the dashboard calls this function again for the whole tab.
        load: function (panel) {
            return setupFilters(panel).then(function () { return drawCharts(panel); });
        }
    });
})(window, document);
