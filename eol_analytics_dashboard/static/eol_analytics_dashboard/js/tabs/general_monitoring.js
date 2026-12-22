/*
 * Tab "Monitoreo general".
 *
 * Both charts draw the median of each week as a line with an error band (first to third quartile), by
 * EOLLineChart (js/charts/line_area_chart.js). This file has its own loader, so it does not depend
 * on the box plot loader of analytics_dashboard.js: it only needs EOLDashboard.registerTab.
 *
 * Data comes from the view, through the JSON block #general_monitoring_config rendered by
 * general_monitoring.html:
 *   - completitud_acumulada -> key "cumulativeCompletionData"
 *   - tiempo_acumulado      -> key "cumulativeTimeData"
 * The block must carry data-d3-src, data-chart-data-src and data-line-chart-src.
 */
(function (window, document) {
    'use strict';

    var dashboard = window.EOLDashboard;
    if (!dashboard) { return; }

    var CONFIG_ID = 'general_monitoring_config';

    // Style of each chart. Colors accept any CSS color, including the predefined dashboard variables
    // (the value after the comma is the fallback when the variable is not defined).
    var COMPLETITUD_CHART = {
        colors: { line: 'var(--tu-green, #00a676)' },
        yMax: 100,          // the values are percentages
        showBand: true,
        valueFormat: function (value) { return value.toFixed(1) + '%'; }
    };

    var TIEMPO_CHART = {
        colors: { line: 'var(--tu-blue, #087db2)' },
        showBand: true,
        valueFormat: dashboard.formatHours,   // hours as HH:mm in the tooltip...
        hoursAxis: dashboard.hoursAxis        // ...and in the y axis
    };

    // Resolved at call time so the translation catalog can be loaded after this file.
    function gettext(msgid) {
        return typeof window.gettext === 'function' ? window.gettext(msgid) : msgid;
    }

    /* ---------- own helpers (independent of the box plot loader) ---------- */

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

    function setState(wrapper, state) {
        if (!wrapper) { return; }
        wrapper.setAttribute('data-state', state);
        wrapper.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
    }

    function readConfig() {
        var node = document.getElementById(CONFIG_ID);
        var config = {};
        try {
            config = node ? (JSON.parse(node.textContent) || {}) : {};
        } catch (error) {
            console.error('[general_monitoring] Invalid config block "' + CONFIG_ID + '"', error);
        }
        return { node: node, values: config };
    }

    /**
     * Draws one line chart. Resolves true when it was drawn.
     *   options: { chartId, configKey, yLabel(), chartOptions }
     */
    function loadLineChart(panel, options) {
        var wrapper = panel.querySelector('#' + options.chartId + '-chart-wrapper');
        var container = panel.querySelector('#' + options.chartId + '-chart');
        var cfg = readConfig();
        var node = cfg.node;

        setState(wrapper, 'loading');

        return Promise.all([
            ensure(node && node.getAttribute('data-d3-src'), function () { return !!window.d3; }),
            ensure(node && node.getAttribute('data-chart-data-src'), function () { return !!window.EOLChartData; }),
            ensure(node && node.getAttribute('data-line-chart-src'), function () { return !!window.EOLLineChart; })
        ]).then(function () {
            // The data already comes from the view, so it is used as it is ({ "weeks": [...] }).
            return cfg.values[options.configKey] || null;
        }).then(function (data) {
            var items = window.EOLChartData.getCourseWeeks(data, cfg.values.courseId);
            if (!items.length) {
                setState(wrapper, 'empty');
                return false;
            }
            // Mark it ready before drawing, so the container is visible and has a width.
            setState(wrapper, 'ready');
            window.EOLLineChart.render(window.d3, container, items,
                Object.assign({ yLabel: options.yLabel() }, options.chartOptions));
            return true;
        }).catch(function (error) {
            console.error('[general_monitoring] Could not show "' + options.chartId + '"', error);
            setState(wrapper, 'error');
            return false;
        });
    }

    dashboard.registerTab('general_monitoring', {
        // The retry button of the dashboard calls this function again for the whole tab.
        load: function (panel) {
            return Promise.all([
                loadLineChart(panel, {
                    chartId: 'completitud-acumulada',
                    configKey: 'cumulativeCompletionData',
                    chartOptions: COMPLETITUD_CHART,
                    yLabel: function () { return gettext('Completitud acumulada'); }
                }),
                loadLineChart(panel, {
                    chartId: 'tiempo-acumulado',
                    configKey: 'cumulativeTimeData',
                    chartOptions: TIEMPO_CHART,
                    yLabel: function () { return gettext('Horas de conexión acumulada'); }
                })
            ]).then(function (results) {
                return results.some(Boolean);
            });
        }
    });
})(window, document);
