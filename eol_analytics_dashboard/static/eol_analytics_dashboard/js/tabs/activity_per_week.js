/*
 * Tab "Actividad por semana".
 *
 *  - dedicacion_semanal: box plot by week, drawn by the shared loader EOLDashboard.loadBoxPlotChart.
 *    Its data comes from the view, through the key "weeklyDedicationData" of the JSON block
 *    #activity_per_week_config rendered by activity_per_week.html.
 *  - participacion_semanal: bars (median dedication) + line (participation %), drawn by
 *    EOLBarLineChart with the loader of this file (independent of the box plot loader). Its data comes
 *    from the view, through the key "weeklyParticipationData" of the same JSON block.
 */
(function (window, document) {
    'use strict';

    var dashboard = window.EOLDashboard;
    if (!dashboard) { return; }

    // Resolved at call time so the translation catalog can be loaded after this file.
    function gettext(msgid) {
        return typeof window.gettext === 'function' ? window.gettext(msgid) : msgid;
    }

    /* ---------- Participación semanal: own loader (independent of the box plot loader) ---------- */

    var CONFIG_ID = 'activity_per_week_config';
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

    // Resolves true when the chart was drawn.
    function loadParticipacionSemanal(panel) {
        var wrapper = panel.querySelector('#participacion-semanal-chart-wrapper');
        var container = panel.querySelector('#participacion-semanal-chart');
        var node = document.getElementById(CONFIG_ID);
        var config = {};

        setState(wrapper, 'loading');

        try {
            config = node ? (JSON.parse(node.textContent) || {}) : {};
        } catch (error) {
            console.error('[activity_per_week] Invalid config block "' + CONFIG_ID + '"', error);
        }

        return Promise.all([
            ensure(node && node.getAttribute('data-d3-src'), function () { return !!window.d3; }),
            ensure(node && node.getAttribute('data-bar-line-chart-src'), function () { return !!window.EOLBarLineChart; })
        ]).then(function () {
            var items = window.EOLBarLineChart.parseWeeks(config.weeklyParticipationData);
            if (!items.length) {
                setState(wrapper, 'empty');
                return false;
            }
            // Mark it ready before drawing, so the container is visible and has a width.
            setState(wrapper, 'ready');
            window.EOLBarLineChart.render(window.d3, container, items, {
                barLabel: gettext('Horas de dedicación semanal [mediana]'),
                lineLabel: gettext('Porcentaje de participación semanal'),
                valueFormat: dashboard.formatHours,   // hours as HH:mm in the tooltip...
                hoursAxis: dashboard.hoursAxis        // ...and in the left axis
            });
            return true;
        }).catch(function (error) {
            console.error('[activity_per_week] Could not show "participacion-semanal"', error);
            setState(wrapper, 'error');
            return false;
        });
    }

    dashboard.registerTab('activity_per_week', {
        // The retry button of the dashboard calls this function again for the whole tab.
        load: function (panel) {
            return Promise.all([
                dashboard.loadBoxPlotChart(panel, {
                    configId: 'activity_per_week_config',
                    chartId: 'dedicacion-semanal',
                    configKey: 'weeklyDedicationData',
                    yLabel: function () { return gettext('Horas de dedicación semanal'); },
                    chartOptions: {
                        valueFormat: dashboard.formatHours,   // hours as HH:mm in the tooltip...
                        hoursAxis: dashboard.hoursAxis        // ...and in the y axis
                    }
                }),
                loadParticipacionSemanal(panel)
            ]).then(function (results) {
                return results.some(Boolean);
            });
        }
    });
})(window, document);
